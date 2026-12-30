# DESIGN.md — Anti-Slop UI & Design System Contract

This document defines non-negotiable UI standards for this repository. When generating or modifying UI, prioritize clarity, density, and existing system primitives over decoration.

## 1. Hard Bans (AI Slop Checklist)

Do NOT generate any of the following unless explicitly requested in the task prompt:

- **Gradients:** Purple-to-blue, indigo-to-violet, rainbow mesh backgrounds, or decorative glow halos.
- **Surfaces:** Floating glassmorphism (`backdrop-blur` cards), heavy ambient drop shadows, or nested card-inside-card wrappers.
- **Marketing templates:** 3-column feature-card heroes, oversized display badges, bouncing/pulse marketing icons, or gratuitous stats ribbons.
- **Copy clichés:** `"next-gen"`, `"seamless"`, `"effortless"`, `"unlock your potential"`, `"supercharge"`, `"AI-powered"` badges, or Lorem Ipsum.
- **Invented styling:** Ad-hoc hex colors, one-off CSS variables, or inline `style={{}}` overrides when a token or primitive exists.

## 2. Color & Surface System

- **Neutrals first:** Use neutral grays for backgrounds, dividers, and secondary text; maintain WCAG AA contrast (at least 4.5:1 for body text).
- **Accent discipline:** Use at most **one** primary accent color (`#1f49d6`) for primary actions and active focus states.
- **Semantic states only:** Reserve red/amber/green/blue strictly for errors, warnings, success, and informational status—never for decoration.
- **Borders over shadows:** Prefer `1px` hairline borders and subtle background shifts over elevation shadows.
