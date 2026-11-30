import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const source = fs.readFileSync('src/lib/api.ts', 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;

function requestInterceptor(token) {
  let intercept;
  const api = { interceptors: { request: { use: (handler) => { intercept = handler; } } } };
  const axios = { create: () => api };
  vm.runInNewContext(js, {
    exports: {},
    require: () => axios,
    process: { env: {} },
    window: {},
    sessionStorage: { getItem: () => token },
  });
  return intercept;
}

function configWithAuthorization(initial) {
  let authorization = initial;
  return {
    headers: {
      get: () => authorization,
      set: (_name, value) => { authorization = value; },
    },
    authorization: () => authorization,
  };
}

test('usa o token da sessão da aba', () => {
  const config = configWithAuthorization(undefined);
  requestInterceptor('token-da-aba')(config);
  assert.equal(config.authorization(), 'Bearer token-da-aba');
});

test('preserva a autorização explícita de requisições administrativas', () => {
  const config = configWithAuthorization('Bearer token-admin');
  requestInterceptor('token-da-aba')(config);
  assert.equal(config.authorization(), 'Bearer token-admin');
});

test('resolve baseURL dinamicamente com o IP ou domínio da VPS quando acessado remotamente', () => {
  let createdBaseUrl;
  const api = { interceptors: { request: { use: () => {} } } };
  const axios = {
    create: (opts) => {
      createdBaseUrl = opts.baseURL;
      return api;
    },
  };
  const exportsObj = {};
  vm.runInNewContext(js, {
    exports: exportsObj,
    require: () => axios,
    process: { env: {} },
    window: { location: { protocol: 'http:', hostname: '203.0.113.50' } },
    sessionStorage: { getItem: () => null },
  });
  assert.equal(createdBaseUrl, 'http://203.0.113.50:3333');
});
