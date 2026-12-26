#!/usr/bin/env node
/**
 * mcp-lab —— 手写 MCP Server（零依赖）
 *
 * 传输：stdio，消息按行分隔（每行一个 JSON-RPC 对象）。
 * 支持：initialize / notifications/initialized / ping / tools/list / tools/call
 *       resources/list / resources/templates/list（返回空）
 *
 * 为什么手写：MCP 的骨架就是 JSON-RPC 2.0，把它们看清楚，
 * 之后无论用哪个 SDK、哪种传输，都只是换壳。
 */

import { createInterface } from 'node:readline';
import { platform, version as nodeVersion, cwd } from 'node:process';

const SERVER_INFO = { name: 'mcp-lab', version: '0.1.0' };
const PROTOCOL_VERSION = '2025-06-18';

// ---------------------------------------------------------------- 工具定义

const tools = [
  {
    name: 'echo',
    description: '原样返回传入的文本，用于最小冒烟测试。',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: '要回显的文本' } },
      required: ['text'],
      additionalProperties: false,
    },
    run: ({ text }) => String(text),
  },
  {
    name: 'add',
    description: '把两个数字相加，演示参数校验与错误返回。',
    inputSchema: {
      type: 'object',
      properties: {
        a: { type: 'number', description: '第一个加数' },
        b: { type: 'number', description: '第二个加数' },
      },
      required: ['a', 'b'],
      additionalProperties: false,
    },
    run: ({ a, b }) => {
      if (typeof a !== 'number' || typeof b !== 'number' || Number.isNaN(a) || Number.isNaN(b)) {
        throw new Error('a 和 b 必须是数字');
      }
      return String(a + b);
    },
  },
  {
    name: 'now',
    description: '返回当前时间（ISO 8601）。可传入 IANA 时区，如 Asia/Shanghai。',
    inputSchema: {
      type: 'object',
      properties: { tz: { type: 'string', description: 'IANA 时区，默认系统时区' } },
      required: [],
      additionalProperties: false,
    },
    run: ({ tz }) => {
      const date = new Date();
      if (!tz) return date.toISOString();
      try {
        return new Intl.DateTimeFormat('sv-SE', {
          timeZone: tz,
          dateStyle: 'short',
          timeStyle: 'long',
        }).format(date);
      } catch {
        throw new Error(`无法识别的时区：${tz}`);
      }
    },
  },
  {
    name: 'env_info',
    description: '返回运行本 server 的 Node 版本、平台和工作目录。',
    inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
    run: () => JSON.stringify({ node: nodeVersion, platform, cwd: cwd() }, null, 2),
  },
];

// ---------------------------------------------------------------- 协议实现

function ok(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function fail(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/** 处理单个 JSON-RPC 消息，返回响应对象；通知类消息返回 null。 */
function dispatch(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
    return fail(null, -32600, 'Invalid Request：需要 JSON-RPC 2.0 对象');
  }
  const { id, method, params } = msg;

  switch (method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {}, resources: {} },
        serverInfo: SERVER_INFO,
        instructions: 'mcp-lab 是教学用 MCP server，试试 tools: echo / add / now / env_info。',
      });

    case 'notifications/initialized':
      return null; // 通知，无需响应

    case 'ping':
      return ok(id, {});

    case 'tools/list':
      return ok(id, {
        tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      });

    case 'tools/call': {
      const name = params?.name;
      const args = params?.arguments ?? {};
      const tool = tools.find((t) => t.name === name);
      if (!tool) return fail(id, -32602, `未知工具：${name}`);
      try {
        const text = tool.run(args);
        return ok(id, { content: [{ type: 'text', text }], isError: false });
      } catch (error) {
        // 工具执行失败属于“结果里的错误”，不是协议错误
        return ok(id, { content: [{ type: 'text', text: String(error?.message ?? error) }], isError: true });
      }
    }

    case 'resources/list':
      return ok(id, { resources: [] });

    case 'resources/templates/list':
      return ok(id, { resourceTemplates: [] });

    default:
      return fail(id, -32601, `未实现的方法：${method}`);
  }
}

// ---------------------------------------------------------------- stdio 主循环

const rl = createInterface({ input: process.stdin, terminal: false });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let reply;
  try {
    reply = dispatch(JSON.parse(trimmed));
  } catch {
    reply = fail(null, -32700, 'Parse error：不是合法 JSON');
  }
  if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
});

rl.on('close', () => process.exit(0));
