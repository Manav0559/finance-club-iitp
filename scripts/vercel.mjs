import {copyFile} from 'node:fs/promises';
import './prepare.mjs';
await copyFile('finance/index.html','public/index.html');
