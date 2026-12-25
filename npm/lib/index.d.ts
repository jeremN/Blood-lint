export interface LintMessage {
	ruleId: string | null;
	severity: 1 | 2;
	message: string;
	line: number;
	column: number;
	endLine?: number;
	endColumn?: number;
	fatal?: true;
	fix?: { range: [number, number]; text: string };
}

export interface LintResult {
	filePath: string;
	messages: LintMessage[];
	errorCount: number;
	fatalErrorCount: number;
	warningCount: number;
	fixableErrorCount: number;
	fixableWarningCount: number;
	/** The fixed text, when `fix` was asked for. */
	output?: string;
}

export function lintText(
	code: string,
	options?: { filePath?: string; config?: object; cwd?: string; fix?: boolean },
): Promise<LintResult>;

export function lintFiles(paths: string | string[], options?: { cwd?: string; args?: string[] }): Promise<LintResult[]>;
