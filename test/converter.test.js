'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const {
  ConversionError,
  convertMrpack,
  openMrpack,
  summarizeTarget
} = require('../converter.js');
const { baseIndex, bytesOf, fileEntry, makePack, mockFetch } = require('./helpers.js');

function mainFixture() {
  const content = {
    shared: Buffer.from('shared-mod-bytes'),
    clientOnly: Buffer.from('client-only-bytes'),
    serverOnly: Buffer.from('server-only-bytes'),
    optional: Buffer.from('optional-bytes'),
    mirror: Buffer.from('mirror-bytes'),
    fallback: Buffer.from('fallback-bytes'),
    settings: Buffer.from('settings-from-file')
  };
  const routes = {
    'https://cdn.test/shared.jar': content.shared,
    'https://cdn.test/client.jar': content.clientOnly,
    'https://cdn.test/server.jar': content.serverOnly,
    'https://cdn.test/optional.jar': content.optional,
    'https://cdn.test/mirror-missing.jar': 404,
    'https://cdn.test/mirror.jar': content.mirror,
    'https://cdn.test/fallback-wrong.jar': Buffer.from('wrong bytes'),
    'https://cdn.test/fallback.jar': content.fallback,
    'https://cdn.test/settings.jar': content.settings
  };
  const index = baseIndex([
    fileEntry('mods/shared.jar', 'https://cdn.test/shared.jar', content.shared),
    fileEntry('mods/client-only.jar', 'https://cdn.test/client.jar', content.clientOnly, {
      client: 'required',
      server: 'unsupported'
    }),
    fileEntry('mods/server-only.jar', 'https://cdn.test/server.jar', content.serverOnly, {
      client: 'unsupported',
      server: 'required'
    }),
    fileEntry('mods/optional.jar', 'https://cdn.test/optional.jar', content.optional, {
      client: 'optional',
      server: 'optional'
    }),
    fileEntry('mods/mirror.jar', [
      'https://cdn.test/mirror-missing.jar',
      'https://cdn.test/mirror.jar'
    ], content.mirror),
    fileEntry('mods/fallback.jar', [
      'https://cdn.test/fallback-wrong.jar',
      'https://cdn.test/fallback.jar'
    ], content.fallback),
    fileEntry('config/settings.cfg', 'https://cdn.test/settings.jar', content.settings)
  ]);
  const extras = {
    'overrides/config/settings.cfg': 'from-common',
    'overrides/config/common.txt': 'common',
    'overrides/options.txt': 'common-options',
    'ignored-folder/notes.txt': 'not-an-override',
    'overrides/mods/from-override.jar': 'override jar',
    'client-overrides/config/settings.cfg': 'from-client',
    'client-overrides/options.txt': 'client-options',
    'client-overrides/mods/local.jar': 'local client jar',
    'server-overrides/config/settings.cfg': 'from-server',
    'server-overrides/config/server-only.cfg': 'server-only-config',
    'server-overrides/options.txt': 'server-options'
  };
  return { content: content, routes: routes, index: index, extras: extras };
}

test('openMrpack reads metadata and summarizeTarget applies side rules', async () => {
  const data = Buffer.from('same-bytes');
  const index = baseIndex([
    fileEntry('mods/shared.jar', 'https://cdn.test/x.jar', data),
    fileEntry('mods/client.jar', 'https://cdn.test/x.jar', data, { client: 'required', server: 'unsupported' }),
    fileEntry('mods/server.jar', 'https://cdn.test/x.jar', data, { client: 'unsupported', server: 'required' }),
    fileEntry('mods/optional.jar', 'https://cdn.test/x.jar', data, { client: 'optional', server: 'optional' })
  ]);
  const extras = {
    'overrides/options.txt': 'common',
    'client-overrides/options.txt': 'client',
    'server-overrides/server.txt': 'server'
  };
  const session = await openMrpack(await makePack(index, extras));

  assert.equal(session.pack.name, 'Test Pack');
  assert.equal(session.pack.versionId, '1.2.3');
  assert.equal(session.pack.summary, 'A small pack for tests.');
  assert.equal(session.pack.minecraft, '1.21.1');
  assert.deepEqual(session.pack.loaders, [{ id: 'fabric-loader', label: 'Fabric', version: '0.16.5' }]);
  assert.equal(session.pack.fileCount, 4);
  assert.deepEqual(session.pack.overrideCounts, { common: 1, client: 1, server: 1 });

  const client = summarizeTarget(session, { side: 'client', includeOptional: true });
  assert.deepEqual(client, {
    side: 'client',
    includeOptional: true,
    fileCount: 3,
    skippedUnsupported: 1,
    skippedOptional: 0,
    optionalIncluded: 1,
    overrideCount: 2,
    totalBytes: data.length * 3
  });

  const clientNoOptional = summarizeTarget(session, { side: 'client', includeOptional: false });
  assert.equal(clientNoOptional.fileCount, 2);
  assert.equal(clientNoOptional.skippedOptional, 1);
  assert.equal(clientNoOptional.optionalIncluded, 0);

  const server = summarizeTarget(session, { side: 'server', includeOptional: true });
  assert.equal(server.fileCount, 3);
  assert.equal(server.skippedUnsupported, 1);
  assert.equal(server.overrideCount, 2);

  assert.throws(() => summarizeTarget(session, { side: 'sideways' }), ConversionError);
});

test('client conversion downloads, checks hashes, and merges overrides', async () => {
  const fixture = mainFixture();
  const session = await openMrpack(await makePack(fixture.index, fixture.extras));
  const fetchImpl = mockFetch(fixture.routes);
  const events = [];

  const result = await convertMrpack({
    session: session,
    side: 'client',
    includeOptional: true,
    fileName: 'my pack.mrpack',
    fetchImpl: fetchImpl,
    onProgress: function (event) { events.push(event); }
  });

  assert.equal(result.fileName, 'my-pack-client.zip');
  assert.equal(result.report.downloaded, 6);
  assert.equal(result.report.failed.length, 0);
  assert.equal(result.report.skippedUnsupported, 1);
  assert.equal(result.report.skippedOptional, 0);
  assert.equal(result.report.optionalIncluded, 1);
  assert.equal(result.report.overridesAdded, 7);
  const expectedBytes = ['shared', 'clientOnly', 'optional', 'mirror', 'fallback', 'settings']
    .reduce(function (sum, key) { return sum + fixture.content[key].length; }, 0);
  assert.equal(result.report.bytesDownloaded, expectedBytes);
  assert.equal(result.report.bytesTotal, expectedBytes);

  const out = await JSZip.loadAsync(result.archive);
  assert.equal(await bytesOf(out, 'mods/shared.jar'), fixture.content.shared.toString());
  assert.equal(await bytesOf(out, 'mods/client-only.jar'), fixture.content.clientOnly.toString());
  assert.equal(await bytesOf(out, 'mods/optional.jar'), fixture.content.optional.toString());
  assert.equal(await bytesOf(out, 'mods/mirror.jar'), fixture.content.mirror.toString());
  assert.equal(await bytesOf(out, 'mods/fallback.jar'), fixture.content.fallback.toString());
  assert.equal(out.file('mods/server-only.jar'), null);

  assert.equal(await bytesOf(out, 'config/settings.cfg'), 'from-client');
  assert.equal(await bytesOf(out, 'config/common.txt'), 'common');
  assert.equal(await bytesOf(out, 'config/server-only.cfg'), null);
  assert.equal(await bytesOf(out, 'options.txt'), 'client-options');
  assert.equal(await bytesOf(out, 'mods/local.jar'), 'local client jar');
  assert.equal(await bytesOf(out, 'mods/from-override.jar'), 'override jar');
  assert.equal(await bytesOf(out, 'ignored-folder/notes.txt'), null);
  assert.equal(out.file('modrinth.index.json'), null);
  assert.equal(out.file('FAILED_DOWNLOADS.txt'), null);

  const readme = await bytesOf(out, 'README-INSTALL.txt');
  assert.match(readme, /Test Pack/);
  assert.match(readme, /Version 1\.2\.3/);
  assert.match(readme, /Target: Client/);
  assert.match(readme, /Minecraft: 1\.21\.1/);
  assert.match(readme, /Loader: Fabric 0\.16\.5/);
  assert.match(readme, /Optional files from the pack were included\./);
  assert.match(readme, /6 pack files downloaded/);
  assert.match(readme, /All listed files were added\./);

  assert.equal(fetchImpl.calls.length, 8);
  assert.ok(fetchImpl.calls.includes('https://cdn.test/mirror-missing.jar'));
  assert.ok(fetchImpl.calls.includes('https://cdn.test/fallback-wrong.jar'));
  assert.ok(!fetchImpl.calls.includes('https://cdn.test/server.jar'));

  assert.equal(events[0].phase, 'prepare');
  assert.equal(events[events.length - 1].phase, 'done');
  assert.equal(events[events.length - 1].completed, 14);
  assert.equal(events[events.length - 1].total, 14);
  assert.ok(events.some(function (event) { return event.phase === 'download'; }));
  assert.ok(events.some(function (event) { return event.phase === 'overrides'; }));
  assert.ok(events.some(function (event) { return event.phase === 'pack'; }));
});

test('server conversion excludes client files and uses server overrides', async () => {
  const fixture = mainFixture();
  const session = await openMrpack(await makePack(fixture.index, fixture.extras));
  const fetchImpl = mockFetch(fixture.routes);

  const result = await convertMrpack({
    session: session,
    side: 'server',
    includeOptional: false,
    fetchImpl: fetchImpl
  });

  assert.equal(result.fileName, 'Test-Pack-server.zip');
  assert.equal(result.report.downloaded, 5);
  assert.equal(result.report.failed.length, 0);
  assert.equal(result.report.skippedUnsupported, 1);
  assert.equal(result.report.skippedOptional, 1);
  assert.equal(result.report.optionalIncluded, 0);
  assert.equal(result.report.overridesAdded, 7);

  const out = await JSZip.loadAsync(result.archive);
  assert.equal(await bytesOf(out, 'mods/shared.jar'), fixture.content.shared.toString());
  assert.equal(await bytesOf(out, 'mods/server-only.jar'), fixture.content.serverOnly.toString());
  assert.equal(out.file('mods/client-only.jar'), null);
  assert.equal(out.file('mods/optional.jar'), null);
  assert.equal(await bytesOf(out, 'config/settings.cfg'), 'from-server');
  assert.equal(await bytesOf(out, 'config/server-only.cfg'), 'server-only-config');
  assert.equal(await bytesOf(out, 'config/common.txt'), 'common');
  assert.equal(await bytesOf(out, 'options.txt'), 'server-options');
  assert.equal(out.file('mods/local.jar'), null);
  assert.equal(await bytesOf(out, 'mods/from-override.jar'), 'override jar');
  assert.equal(out.file('FAILED_DOWNLOADS.txt'), null);

  const readme = await bytesOf(out, 'README-INSTALL.txt');
  assert.match(readme, /Target: Server/);
  assert.match(readme, /Optional files from the pack were not included\./);
  assert.match(readme, /5 pack files downloaded/);

  assert.equal(fetchImpl.calls.length, 7);
  assert.ok(!fetchImpl.calls.includes('https://cdn.test/client.jar'));
  assert.ok(!fetchImpl.calls.includes('https://cdn.test/optional.jar'));
});

test('failed downloads and unsafe paths are reported in the ZIP', async () => {
  const good = Buffer.from('good bytes');
  const windows = Buffer.from('windows path bytes');
  const missing = Buffer.from('missing bytes');
  const tampered = Buffer.from('expected bytes');
  const index = baseIndex([
    fileEntry('mods/good.jar', 'https://cdn.test/good.jar', good),
    fileEntry('mods\\windows.jar', 'https://cdn.test/windows.jar', windows),
    fileEntry('mods/missing.jar', [
      'https://cdn.test/missing-1.jar',
      'https://cdn.test/missing-2.jar'
    ], missing),
    fileEntry('mods/tampered.jar', 'https://cdn.test/tampered.jar', tampered),
    fileEntry('../evil.jar', 'https://cdn.test/evil.jar', Buffer.from('evil')),
    fileEntry('/abs.jar', 'https://cdn.test/abs.jar', Buffer.from('abs')),
    fileEntry('mods/insecure.jar', 'http://cdn.test/insecure.jar', Buffer.from('insecure'))
  ]);
  const fetchImpl = mockFetch({
    'https://cdn.test/good.jar': good,
    'https://cdn.test/windows.jar': windows,
    'https://cdn.test/tampered.jar': Buffer.from('tampered bytes'),
    'https://cdn.test/evil.jar': Buffer.from('evil'),
    'https://cdn.test/abs.jar': Buffer.from('abs')
  });
  const session = await openMrpack(await makePack(index));

  const result = await convertMrpack({ session: session, fetchImpl: fetchImpl });

  assert.equal(result.fileName, 'Test-Pack-client.zip');
  assert.equal(result.report.downloaded, 2);
  assert.equal(result.report.failed.length, 5);
  assert.deepEqual(result.report.failed.map(function (failure) { return failure.path; }), [
    'mods/missing.jar',
    'mods/tampered.jar',
    '../evil.jar',
    '/abs.jar',
    'mods/insecure.jar'
  ]);
  const reasons = result.report.failed.map(function (failure) { return failure.reason; });
  assert.match(reasons[0], /HTTP 404/);
  assert.match(reasons[1], /SHA-512 hash does not match/);
  assert.match(reasons[2], /stay inside the pack folder/);
  assert.match(reasons[3], /stay inside the pack folder/);
  assert.match(reasons[4], /not HTTPS/);
  assert.deepEqual(result.report.failed[0].tried, [
    'https://cdn.test/missing-1.jar',
    'https://cdn.test/missing-2.jar'
  ]);

  const out = await JSZip.loadAsync(result.archive);
  assert.equal(await bytesOf(out, 'mods/good.jar'), good.toString());
  assert.equal(await bytesOf(out, 'mods/windows.jar'), windows.toString());
  assert.equal(out.file('mods/missing.jar'), null);
  assert.equal(out.file('mods/tampered.jar'), null);
  assert.equal(out.file('../evil.jar'), null);
  assert.equal(out.file('evil.jar'), null);
  assert.equal(out.file('/abs.jar'), null);
  assert.equal(out.file('abs.jar'), null);
  assert.equal(out.file('mods/insecure.jar'), null);

  const failures = await bytesOf(out, 'FAILED_DOWNLOADS.txt');
  assert.ok(failures);
  assert.match(failures, /mods\/missing\.jar/);
  assert.match(failures, /HTTP 404/);
  assert.match(failures, /https:\/\/cdn\.test\/missing-2\.jar/);
  assert.match(failures, /mods\/tampered\.jar/);
  assert.match(failures, /SHA-512 hash does not match\./);
  assert.match(failures, /\.\.\/evil\.jar/);
  assert.match(failures, /\/abs\.jar/);
  assert.match(failures, /mods\/insecure\.jar/);

  const readme = await bytesOf(out, 'README-INSTALL.txt');
  assert.match(readme, /5 files could not be added\. See FAILED_DOWNLOADS\.txt\./);

  assert.equal(fetchImpl.calls.length, 5);
  assert.ok(fetchImpl.calls.includes('https://cdn.test/missing-1.jar'));
  assert.ok(fetchImpl.calls.includes('https://cdn.test/missing-2.jar'));
  assert.ok(!fetchImpl.calls.includes('https://cdn.test/evil.jar'));
  assert.ok(!fetchImpl.calls.includes('https://cdn.test/abs.jar'));
  assert.ok(!fetchImpl.calls.includes('http://cdn.test/insecure.jar'));
});

async function expectConversionError(promise, pattern) {
  await assert.rejects(promise, function (error) {
    return error instanceof ConversionError && pattern.test(error.message);
  });
}

test('invalid packs are rejected with helpful errors', async () => {
  await expectConversionError(openMrpack(new Uint8Array([1, 2, 3])), /not a valid ZIP/);

  const noIndex = await new JSZip()
    .file('overrides/options.txt', 'x')
    .generateAsync({ type: 'uint8array' });
  await expectConversionError(openMrpack(noIndex), /modrinth\.index\.json is missing/);
  await expectConversionError(openMrpack(await makePack('{not json')), /not valid JSON/);
  await expectConversionError(
    openMrpack(await makePack({ formatVersion: 2, game: 'minecraft', files: [] })),
    /format version/i
  );
  await expectConversionError(
    openMrpack(await makePack({ formatVersion: 1, game: 'terraria', files: [] })),
    /only supports Minecraft/
  );
  await expectConversionError(
    openMrpack(await makePack({ formatVersion: 1, game: 'minecraft' })),
    /no files list/
  );
});

test('conversion can be cancelled', async () => {
  const index = baseIndex([
    fileEntry('mods/slow.jar', 'https://cdn.test/slow.jar', Buffer.from('slow'))
  ]);
  const session = await openMrpack(await makePack(index));
  let startedResolve;
  const started = new Promise(function (resolve) { startedResolve = resolve; });
  const fetchImpl = function (url, init) {
    startedResolve();
    return new Promise(function (resolve, reject) {
      init.signal.addEventListener('abort', function () {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    });
  };
  const controller = new AbortController();
  const promise = convertMrpack({ session: session, fetchImpl: fetchImpl, signal: controller.signal });

  await started;
  controller.abort();
  await assert.rejects(promise, function (error) { return error.name === 'AbortError'; });
});
