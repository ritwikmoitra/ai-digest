# 📰 AI Digest

> Weekly AI news digest from YouTube, newsletters, and blogs with career synthesis

[![MCP Server](https://img.shields.io/badge/MCP_Server-Vercel-black)](https://ai-digest.vercel.app/api/mcp)
[![Claude Skill](https://img.shields.io/badge/Claude-Skill-violet)](https://github.com/ritwikmoitra26/ai-digest)

## The problem
Staying current with AI developments across YouTube, newsletters, and blogs is time-consuming and fragmented. Manually curating relevant content weekly and mapping it to career goals requires significant effort that could be automated.

## How it works
Scrapes YouTube channels, Gmail newsletters, and curated AI blogs from the last 7 days, then collates everything into a formatted Google Doc saved to Drive. Also offers profile synthesis to match articles to AI PM skill gaps, and brainstorming mode to generate B2C product ideas from digest trends.

## MCP Server (Claude Desktop)

Add to `%APPDATA%\Claude\claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "ai-digest": {
      "command": "C:\\Program Files\\nodejs\\npx.cmd",
      "args": ["mcp-remote", "https://ai-digest.vercel.app/api/mcp"]
    }
  }
}
```

## Tech stack
YouTube RSS, Gmail API, Google Docs, Google Drive, Web Scraping, AI Career Intelligence

## Project structure
```
ai-digest/
  mcp-server/       ← Vercel MCP server
    server.js
    package.json
    vercel.json
  .claude/
    skill-config.md ← Original Claude skill definition
  CLAUDE.md
  README.md
```
---
Built with the Claude AI Portfolio Builder
