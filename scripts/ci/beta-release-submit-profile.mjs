// Writes the App Store Connect app id into the beta submit profile. `eas submit` needs it in
// non-interactive mode and does not expand environment variables in this eas.json field.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EAS_JSON = 'apps/mobile/eas.json';

export function withAscAppId(easConfig, ascAppId) {
  const { submit } = easConfig;
  const ios = { ...submit.beta.ios, ascAppId };
  return { ...easConfig, submit: { ...submit, beta: { ...submit.beta, ios } } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const easConfig = JSON.parse(readFileSync(EAS_JSON, 'utf8'));
  writeFileSync(EAS_JSON, `${JSON.stringify(withAscAppId(easConfig, process.env.ASC_APP_ID.trim()), null, 2)}\n`);
}
