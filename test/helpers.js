'use strict';

const { createHash } = require('node:crypto');
const JSZip = require('jszip');

function hashesFor(data) {
  const buffer = Buffer.from(data);
  return {
    sha1: createHash('sha1').update(buffer).digest('hex'),
    sha512: createHash('sha512').update(buffer).digest('hex')
  };
}

function fileEntry(path, downloads, data, env) {
  return {
    path: path,
    hashes: hashesFor(data),
    env: env || { client: 'required', server: 'required' },
    downloads: Array.isArray(downloads) ? downloads : [downloads],
    fileSize: Buffer.byteLength(data)
  };
}

function baseIndex(files) {
  return {
    formatVersion: 1,
    game: 'minecraft',
    versionId: '1.2.3',
    name: 'Test Pack',
    summary: 'A small pack for tests.',
    dependencies: { minecraft: '1.21.1', 'fabric-loader': '0.16.5' },
    files: files
  };
}

async function makePack(index, extras) {
  const zip = new JSZip();
  zip.file('modrinth.index.json', typeof index === 'string' ? index : JSON.stringify(index));
  const files = extras || {};
  for (const path of Object.keys(files)) {
    zip.file(path, files[path]);
  }
  return zip.generateAsync({ type: 'uint8array' });
}

function mockFetch(routes) {
  const calls = [];
  async function fetchImpl(url, init) {
    calls.push(url);
    const route = Object.prototype.hasOwnProperty.call(routes, url) ? routes[url] : 404;
    if (route instanceof Error) throw route;
    if (typeof route === 'function') return route(url, init);
    if (typeof route === 'number') return new Response('status ' + route, { status: route });
    return new Response(route == null ? '' : route, { status: 200 });
  }
  fetchImpl.calls = calls;
  return fetchImpl;
}

async function bytesOf(zip, path) {
  const entry = zip.file(path);
  if (!entry) return null;
  const raw = await entry.async('uint8array');
  return Buffer.from(raw).toString('utf8');
}

module.exports = {
  baseIndex: baseIndex,
  bytesOf: bytesOf,
  fileEntry: fileEntry,
  hashesFor: hashesFor,
  makePack: makePack,
  mockFetch: mockFetch
};
