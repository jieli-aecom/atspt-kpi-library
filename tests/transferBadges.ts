import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import React from 'react';
import ts from 'typescript';
import { transferGroups } from '../src/sourceLinkTransfers.ts';

// Use the real presentation components in the isolated editor and summary renderers.
const source = readFileSync(new URL('../src/TransferBadges.tsx', import.meta.url), 'utf8');
const components = source.slice(source.indexOf('export function NetworkBadge')).replace(/^export /gm, '');
const compiled = ts.transpileModule(components + '\n({NetworkBadge, TransferTypeBadge, OperatorBadge, TransferBadges});', {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }
}).outputText;
export const badges = runInNewContext(compiled, { React, transferGroups });
