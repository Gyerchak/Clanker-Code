---
title: Blood · develop and test
summary: Build a checked Blood project with reproducible tests
category: Development
tools: blood
optional: clang
example: node studio.mjs blood new app --out Shotplan
technical: language-order docs-first reproducible-work
keywords: blood compiler programming language package test ownership services CLI property testing
---
Use the existing project language and toolchain unless the user chooses Blood. Check blood --version, the project pin, package.blood and workspace.blood before starting. Use blood guide for the installed dialect. Read the bundled Blood skill when available. Check what the build and tests can execute before trusting a project.

For a new example, create a fresh Shotplan folder from /blood. It converts a sequence of frame lengths into contiguous half-open intervals. Cover a realistic input, bad duration and the exact boundary between two shots. Use the compiler's isolated test run while editing, then check the package and run lint. A passing test that never calls main does not prove that the binary builds. Use blood build for a trusted delivery and test the resulting command separately when authorized. Preserve the existing package lock and avoid introducing network dependencies for local checks.
