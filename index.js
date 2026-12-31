/**
 * dsh-preset-factory — 预设工坊
 *
 * 把「自建 Claude 预设」这套方案封成可复用的模板，并提供一个宿主工具
 * `preset_create`：AI 在用户给出预设显示名（name）和预设 id 后调用它，
 * 由它从 template/ 生成一个独立、自包含的 bundle 目录（改写包名、预设 id、
 * 显示名、说明、排序），随后由 AI 用 plugin_manager install_bundle 安装。
 *
 * 模板基于当前本机可用的 @local/dsh-claude-preset（源自 dsh-claude-preset@1.0.4，
 * MIT），并按 DSH 0.4.0-rc.2 的迁移说明删除了已退役的 workflow 插件引用与
 * workflowEngine 隔离。详见 README.md。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-preset-factory';
export const inject = ['tools'];

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_TEMPLATE_DIR = join(HERE, 'template');
const RESERVED_IDS = new Set(['standard', 'chat', 'ptc', 'minimal', 'cordis', 'claude']);
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function dshHome() {
  const h = String(process.env.DSH_HOME ?? '').trim();
  return h || join(homedir(), '.dsh');
}

function defaultOutDir() {
  return join(dshHome(), 'plugin-sources');
}

function validateId(rawId) {
  const id = String(rawId ?? '').trim();
  if (!id) {
    throw new Error('缺少预设 id：请先问用户想用哪个 id（只能小写字母、数字和连字符，如 writer）。');
  }
  if (!ID_RE.test(id)) {
    throw new Error(`预设 id "${id}" 不合法：只能用小写字母、数字和连字符，且不能以连字符开头或结尾（例如 writer、my-writer）。`);
  }
  if (RESERVED_IDS.has(id)) {
    throw new Error(`预设 id "${id}" 是已占用的内置/现有预设 id，请换一个 id。`);
  }
  return id;
}

function validateName(rawName) {
  const displayName = String(rawName ?? '').trim();
  if (!displayName) {
    throw new Error('缺少预设显示名 name：请先问用户这个预设叫什么名字。');
  }
  if (displayName.length > 80) {
    throw new Error('预设显示名太长（最多 80 个字符），请让用户给一个短一点的名字。');
  }
  return displayName;
}

/**
 * 从模板生成一个新预设 bundle。
 * @param {{name:string,id:string,description?:string,order?:number,outDir?:string,templateDir?:string}} input
 */
export function createPreset(input = {}) {
  const id = validateId(input.id);
  const displayName = validateName(input.name);
  const order = Number.isInteger(input.order) && input.order > 0 ? input.order : 100;
  const description = String(input.description ?? '').trim()
    || `${displayName}：基于 Claude 预设模板创建的自定义预设。`;
  const templateDir = resolve(input.templateDir || DEFAULT_TEMPLATE_DIR);
  if (!existsSync(templateDir)) {
    throw new Error(`找不到模板目录：${templateDir}`);
  }
  const outRoot = resolve(input.outDir || defaultOutDir());
  mkdirSync(outRoot, { recursive: true });
  const dir = join(outRoot, `${id}-preset`);
  if (existsSync(dir)) {
    throw new Error(`目标目录已存在：${dir}。请换一个 id，或先确认旧目录怎么处理。`);
  }
  const packageName = `@local/dsh-${id}-preset`;

  cpSync(templateDir, dir, { recursive: true });

  // package.json：改包名与说明
  const pkgPath = join(dir, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.name = packageName;
  pkg.description = description;
  pkg.private = true;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

  // cordis.patch.yml：填入预设 id / 显示名 / 说明 / 排序 / 自引用包名
  const ymlPath = join(dir, 'cordis.patch.yml');
  let yml = readFileSync(ymlPath, 'utf8');
  for (const token of ['__PACKAGE_NAME__', '__PRESET_ID__', '__PRESET_NAME__', '__DESCRIPTION__', '__PRESET_ORDER__']) {
    if (!yml.includes(token)) throw new Error(`模板缺少占位符 ${token}`);
  }
  yml = yml
    .replaceAll('__PACKAGE_NAME__', packageName)
    .replaceAll('__PRESET_ID__', id)
    .replaceAll('__PRESET_NAME__', JSON.stringify(displayName))
    .replaceAll('__DESCRIPTION__', JSON.stringify(description))
    .replaceAll('__PRESET_ORDER__', String(order));
  if (/__PRESET_|__PACKAGE_NAME__|__DESCRIPTION__/.test(yml)) {
    throw new Error('模板占位符未完全替换，已中止。');
  }
  writeFileSync(ymlPath, yml, 'utf8');

  for (const language of ['zh', 'en']) {
    const localePath = join(dir, 'locale', `${language}.json`);
    const locale = JSON.parse(readFileSync(localePath, 'utf8'));
    locale.meta.title = displayName;
    locale.meta.description = `${description} ${locale.meta.description}`;
    writeFileSync(localePath, JSON.stringify(locale, null, 2) + '\n', 'utf8');
  }

  let hash = 2166136261;
  for (const character of id) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  }
  const colors = ['#C06046', '#427C78', '#7961A4', '#A87936', '#4A71A0', '#A7577B', '#53825B', '#926D50'];
  const marks = [
    '<circle cx="18" cy="18" r="4.5" fill="none" stroke="ACCENT" stroke-width="2"/><circle cx="18" cy="18" r="1" fill="ACCENT"/>',
    '<path d="M18 13l5 5-5 5-5-5z" fill="none" stroke="ACCENT" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M14 14h8m-8 4h8m-8 4h8" fill="none" stroke="ACCENT" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M18 13v10m-5-5h10" fill="none" stroke="ACCENT" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="18" r="2" fill="ACCENT"/>',
  ];
  const color = colors[(hash >>> 16) % colors.length];
  const mark = marks[(hash >>> 24) % marks.length].replaceAll('ACCENT', color);
  const icon = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">',
    '  <rect x="6.5" y="8.5" width="23" height="19" rx="3.5" fill="none" stroke="#5A6B85" stroke-width="2"/>',
    `  ${mark}`,
    '</svg>',
    '',
  ].join('\n');
  writeFileSync(join(dir, 'icon.svg'), icon, 'utf8');

  return {
    dir,
    packageName,
    id,
    name: displayName,
    description,
    order,
  };
}

export function apply(ctx, rawConfig = {}) {
  const cfg = { ...(rawConfig || {}) };
  const tool = {
    name: 'preset_create',
    description: [
      '预设工坊（dsh-preset-factory）：按本机 Claude 预设模板创建一个新的 DSH 智能体预设（生成一个独立 bundle 目录，包名、预设 id、显示名、说明、排序都会改好）。',
      '调用前必须先拿到用户指定的预设显示名 name 和预设 id；只要缺一个就先问用户，不要自己编。id 只能用小写字母、数字和连字符。',
      '创建成功后会返回 dir；接着调用 plugin_manager install_bundle(target=dir) 安装，并提醒用户重启 DSH 桌面端生效。',
      '用户只是要改现有预设时不要用这个工具。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '预设显示名（用户指定的名字，如「写作助手」）；用户没说就先问，不要自己编' },
        id: { type: 'string', description: '预设 id（用户指定的 id，只能小写字母/数字/连字符，如 writer）；用户没说就先问，不要自己编' },
        description: { type: 'string', description: '可选：预设的一句话说明；不填自动生成' },
        order: { type: 'integer', description: '可选：预设列表里的排序数字（默认 100）' },
      },
      required: ['name', 'id'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean' },
          message: { type: 'string' },
          dir: { type: 'string' },
          packageName: { type: 'string' },
          id: { type: 'string' },
          name: { type: 'string' },
        },
        required: ['ok', 'message'],
      },
      render: (_a, v) => [{ type: 'text', text: v.message }],
    },
    async execute(args) {
      try {
        const r = createPreset({
          name: args?.name,
          id: args?.id,
          description: args?.description,
          order: args?.order,
          outDir: cfg.outDir,
          templateDir: cfg.templateDir,
        });
        return {
          ok: true,
          dir: r.dir,
          packageName: r.packageName,
          id: r.id,
          name: r.name,
          message: `已创建新预设：${r.dir}（包名 ${r.packageName}，id=${r.id}，显示名=${r.name}）。下一步：调用 plugin_manager install_bundle(target="${r.dir}") 安装，然后提醒用户重启 DSH 桌面端，新预设才会出现在预设列表里。`,
        };
      } catch (error) {
        return { ok: false, message: `创建预设失败：${error?.message ?? String(error)}` };
      }
    },
  };
  ctx.tools.register(tool);
}
