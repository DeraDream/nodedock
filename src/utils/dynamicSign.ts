import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync } from 'expo-crypto';

/**
 * NodeSeek 部分接口（例如投票）要求请求头 x-dynamic-sign：
 *   SHA-1( [方法, 完整地址, User-Agent, 请求体原文].join("\n\n") ) 的十六进制小写
 * GET 请求的请求体是空字符串。规则来自公开资料的调研，站点可能会改，失败时要有退路。
 */
export interface DynamicSignInput {
  method: string;
  url: string;
  userAgent: string;
  body: string;
}

export function buildDynamicSignPayload(input: DynamicSignInput): string {
  return [input.method.toUpperCase(), input.url, input.userAgent, input.body ?? ''].join('\n\n');
}

export async function computeDynamicSign(input: DynamicSignInput): Promise<string> {
  const digest = await digestStringAsync(
    CryptoDigestAlgorithm.SHA1,
    buildDynamicSignPayload(input),
    { encoding: CryptoEncoding.HEX },
  );
  return digest.toLowerCase();
}

export async function dynamicSignHeaders(input: DynamicSignInput): Promise<Record<string, string>> {
  return { 'x-dynamic-sign': await computeDynamicSign(input) };
}
