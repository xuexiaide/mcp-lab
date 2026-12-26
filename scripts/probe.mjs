#!/usr/bin/env node
/**
 * 自检脚本：起一个子进程运行 server，依次走完
 * initialize → notifications/initialized → tools/list → tools/call。
 * 用法：node scripts/probe.mjs
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = join(here, '..', 'src', 'server.js');

const child = spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'inherit'] });
const pending = new Map();
let nextId = 1;
let buffer = '';

child.stdout.on('data', (chunk) => {
  buffer += chunk.toString('utf8');
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id != null && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});

function request(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method} 超时`));
    }, 5000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

function notify(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
}

const results = [];
const check = (label, pass, detail = '') => {
  results.push({ label, pass });
  console.log(`${pass ? '✔' : '✘'} ${label}${detail ? ' — ' + detail : ''}`);
};

try {
  const init = await request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'probe', version: '0.0.1' },
  });
  check('initialize 返回协议版本', init.result?.protocolVersion === '2025-06-18', init.result?.protocolVersion);
  check('声明了 tools 能力', init.result?.capabilities?.tools !== undefined);

  notify('notifications/initialized');

  const list = await request('tools/list', {});
  const names = (list.result?.tools ?? []).map((t) => t.name);
  check('tools/list 含 4 个工具', names.length === 4, names.join(', '));

  const echo = await request('tools/call', { name: 'echo', arguments: { text: 'hello mcp' } });
  check('echo 回显正确', echo.result?.content?.[0]?.text === 'hello mcp');

  const add = await request('tools/call', { name: 'add', arguments: { a: 2, b: 40 } });
  check('add(2,40) = 42', add.result?.content?.[0]?.text === '42', add.result?.content?.[0]?.text);

  const bad = await request('tools/call', { name: 'add', arguments: { a: 'x', b: 1 } });
  check('非法参数返回 isError', bad.result?.isError === true, bad.result?.content?.[0]?.text);

  const now = await request('tools/call', { name: 'now', arguments: { tz: 'Asia/Shanghai' } });
  check('now 可用', typeof now.result?.content?.[0]?.text === 'string', now.result?.content?.[0]?.text);

  const unknown = await request('tools/call', { name: 'nope', arguments: {} });
  check('未知工具返回协议错误', unknown.error?.code === -32602, JSON.stringify(unknown.error));

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  process.exitCode = failed.length === 0 ? 0 : 1;
} catch (error) {
  console.error('探测失败：', error.message);
  process.exitCode = 1;
} finally {
  child.stdin.end();
  child.kill();
}
