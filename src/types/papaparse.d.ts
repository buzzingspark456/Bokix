// Papaparse levereras utan typer. Det här täcker bara det appen använder
// (Papa.parse på en sträng); lägg till fler fält när de behövs.
declare module 'papaparse' {
  export interface ParseError { type: string; code: string; message: string; row?: number; index?: number }
  export interface ParseResult<T> { data: T[]; errors: ParseError[]; meta: Record<string, unknown> }
  export interface ParseConfig { header?: boolean; skipEmptyLines?: boolean | 'greedy'; delimiter?: string; dynamicTyping?: boolean; [key: string]: unknown }
  export function parse<T = string[]>(input: string, config?: ParseConfig): ParseResult<T>;
  const Papa: { parse: typeof parse };
  export default Papa;
}
