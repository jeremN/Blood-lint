#!/usr/bin/env node
'use strict';
require('../lib/start.cjs').start(process.argv.slice(2)).then(
	(code) => {
		process.exitCode = code;
	},
	(e) => {
		console.error(`bloodlint: ${e.message}`);
		process.exitCode = 2;
	},
);
