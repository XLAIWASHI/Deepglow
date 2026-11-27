import { SUPPLEMENTARY_ITEM_DEFINITIONS } from '../src/config/supplementaryItems';
import { Validator } from '../src/config/validate';
import { assetExists, loadDataBundle } from './lib/loadDataBundle';

/**
 * validate:data —— 结构、引用、枚举、范围、映射契约校验。
 * 素材缺失默认只记 warning 并打印计数（第一轮还没有 AI 出图），
 * 需要严格化时加 --strict-assets；逐像素检查在 validate:assets。
 */
function main(): number {
  const strictAssets = process.argv.includes('--strict-assets');
  const { bundle, missingFiles, unreadableFiles } = loadDataBundle();

  // I31：源码补充道具定义（回血药剂）与 JSON 一起校验；data:build 迁移后改为一致性比对。
  const validator = new Validator(bundle, { strictAssets, assetExists, supplementaryItems: SUPPLEMENTARY_ITEM_DEFINITIONS });
  const report = validator.run();

  for (const file of missingFiles) {
    report.error(file, '$', '配置清单要求该文件，但磁盘上不存在');
  }
  for (const file of unreadableFiles) {
    report.error(file, '$', 'JSON 语法错误，无法解析');
  }

  const errors = report.errors;
  const warnings = report.warnings;
  const missingAssetCount = validator.missingAssets;

  for (const issue of report.issues) {
    const tag = issue.level === 'error' ? 'ERROR' : 'WARN ';
    console.log(`${tag} ${issue.file} ${issue.path}: ${issue.message}`);
  }

  console.log('');
  console.log(
    `模式：${strictAssets ? 'strict-assets（缺素材按 error）' : '缺素材按 warning'}；` +
      `清单文件 ${missingFiles.length} 个缺失，配置条目引用的素材 ${missingAssetCount} 个尚未交付。`,
  );
  console.log(`合计 ${errors.length} 个 error，${warnings.length} 个 warning。`);

  if (errors.length > 0) {
    console.error('配置校验失败。');
    return 1;
  }
  console.log('配置校验通过。');
  return 0;
}

process.exitCode = main();
