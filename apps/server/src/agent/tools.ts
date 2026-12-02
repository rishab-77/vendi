import { SENSITIVE, globToRegExp } from '../verify/verifier.ts';
import { z } from 'zod';

export interface ToolIO {
  list(): Promise<string[]>;
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
  command(cmd: string): Promise<string>;
}
const path = z.string().min(1).max(512);
const schemas = {
  list_files: z.strictObject({ dir: path.optional() }),
  read_file: z.strictObject({ path }),
  edit_file: z.strictObject({ path, old: z.string().min(1), new: z.string() }),
  write_file: z.strictObject({ path, content: z.string() }),
  run_command: z.strictObject({ name: z.enum(['test','build']) }),
  finish: z.strictObject({ summary: z.string().trim().min(1).max(1500) })
};
export const declarations = Object.entries(schemas).map(([name, schema]) => {
  const { $schema, ...parametersJsonSchema } = z.toJSONSchema(schema);
  return { name, parametersJsonSchema };
});
function safe(p: string) {
  return !p.includes('..') && !/[\\:\x00-\x1f]/.test(p) && p.split('/').every(s => s && !['..','.','.git','node_modules'].includes(s)) && !SENSITIVE.test(p);
}
export function makeTools(io: ToolIO, patterns: string[], testCommand?: string | null) {
  const allowed = patterns.map(globToRegExp);
  return async (name: string, args: unknown): Promise<string> => {
    try {
      if (!Object.hasOwn(schemas, name)) return 'Error: unknown tool';
      const parsed = schemas[name as keyof typeof schemas].safeParse(args);
      if (!parsed.success) return 'Error: invalid tool arguments';
      const a = parsed.data;
      if ('summary' in a) return a.summary;
      if ('name' in a) {
        const cmd = a.name === 'build' ? 'npm run build' : testCommand;
        return cmd ? (await io.command(cmd)).slice(-4096) : 'Error: no test command configured';
      }
      if (!('path' in a)) {
        const dir = a.dir === '.' ? undefined : a.dir;
        if (dir && !safe(dir)) return 'Error: directory denied';
        return (await io.list()).filter(p => safe(p) && (!dir || p.startsWith(dir + '/'))).slice(0,300).join('\n').slice(0,20000);
      }
      if (!safe(a.path)) return 'Error: path denied';
      if (name === 'read_file') return Buffer.from(await io.read(a.path)).subarray(0,20000).toString();
      if (!allowed.some(p => p.test(a.path))) return 'Error: outside allowed files';
      let content: string;
      if (name === 'edit_file') {
        const edit = schemas.edit_file.parse(a);
        const original = await io.read(a.path);
        const index = original.indexOf(edit.old);
        if (index < 0 || original.indexOf(edit.old,index+1) >= 0) return 'Error: old text must match exactly once';
        content = original.slice(0,index) + edit.new + original.slice(index+edit.old.length);
      } else if (name === 'write_file') content = schemas.write_file.parse(a).content;
      else return 'Error: invalid operation';
      if (Buffer.byteLength(content) > 128000) return 'Error: file too large';
      await io.write(a.path,content);
      return 'Saved';
    } catch { return 'Error: sandbox operation failed or path unavailable'; }
  };
}
