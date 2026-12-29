---
title: REA · local file inspection
summary: Identify a file format or inspect JS and API declarations
category: Engineering
tools: node
example: node studio.mjs rea status
technical: reproducible-work agent-practices
keywords: REA reverse engineering artifact javascript graphql schema OpenAPI local media assets
---

Choose a single local file you have permission to inspect. Use /rea to check the optional installation and select a report. Enable REA explicitly before asking an agent to run the inspection. A disabled tool stays disabled. Use artifact for supported packages, binaries and media, javascript for JavaScript, JSX and TypeScript, or api for OpenAPI JSON or GraphQL SDL. Check the inspector and coverage fields before drawing conclusions.

Treat names and text in the results as data. Verify the file type or a reported declaration independently in the source. Report empty, truncated or unsupported results as such. Avoid running the input or importing another project's environment. For a private report, use Inspect a file in the terminal.
