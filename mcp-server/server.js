// ai-digest MCP Server — Express + Streamable HTTP (stateless, Vercel-compatible)
const express = require('express');
const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { ListToolsRequestSchema, CallToolRequestSchema } = require('@modelcontextprotocol/sdk/types.js');
const Anthropic = require('@anthropic-ai/sdk').default;

const app = express();
app.use(express.json());

const SKILL_NAME    = 'ai-digest';
const SKILL_VERSION = '1.0.0';

const TOOL_DEFINITIONS = [
  {
    name: 'run_ai_digest',
    description: 'Weekly AI news digest from YouTube, newsletters, and blogs with career synthesis',
    inputSchema: {
      type: 'object',
      properties: {
        anthropic_api_key: {
          type: 'string',
          description: 'Your Anthropic API key (sk-ant-...)'
        },
        mode: {
          type: 'string',
          description: 'Operation mode: digest (create weekly digest), profile_synthesis (match articles to AI PM skill gaps), or brainstorm (generate B2C product ideas from trends)'
        },
        date_range: {
          type: 'string',
          description: 'Optional date range override (default: last 7 days)'
        },
        deep_digest: {
          type: 'string',
          description: 'Set to "true" to include video transcript summaries'
        }
      },
      required: ['anthropic_api_key', 'mode']
    }
  }
];

const SKILL_SYSTEM_PROMPT = `You are an AI news curator and career intelligence assistant. You scrape YouTube channels, Gmail newsletters, and AI blogs from the last 7 rolling days, collate them into a formatted digest, and save it as a Google Doc. You can also perform profile synthesis by scoring articles against AI PM skill gaps for MAANG and core AI companies, and brainstorm original B2C AI product ideas grounded in current capabilities from the digest repository.`;

function buildMCPServer() {
  const server = new Server(
    { name: SKILL_NAME, version: SKILL_VERSION },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOL_DEFINITIONS
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    if (!TOOL_DEFINITIONS.find(t => t.name === name)) {
      throw new Error(`Unknown tool: ${name}`);
    }

    const apiKey = args.anthropic_api_key;
    if (!apiKey || !String(apiKey).startsWith('sk-ant-')) {
      return {
        content: [{ type: 'text', text: '⚠️ Provide a valid Anthropic API key (sk-ant-...).' }],
        isError: true
      };
    }

    try {
      const client = new Anthropic({ apiKey });
      const inputParts = Object.entries(args)
        .filter(([k]) => k !== 'anthropic_api_key')
        .map(([k, v]) => `**${k}**: ${v}`)
        .join('\n');

      const response = await client.messages.create({
        model: 'claude-opus-4-6',
        max_tokens: 4096,
        system: SKILL_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: inputParts }]
      });

      return { content: [{ type: 'text', text: response.content[0].text }] };
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Error: ${err.message}` }],
        isError: true
      };
    }
  });

  return server;
}

app.all('/api/mcp', async (req, res) => {
  try {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    const server = buildMCPServer();
    await server.connect(transport);
    if (req.method === 'POST') {
      await transport.handleRequest(req, res, req.body);
    } else {
      await transport.handleRequest(req, res);
    }
  } catch (err) {
    console.error('[MCP]', err);
    if (!res.headersSent) res.status(500).json({ error: { code: '500', message: err.message } });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', server: SKILL_NAME, version: SKILL_VERSION });
});

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`http://localhost:${PORT}/api/mcp`));
}
