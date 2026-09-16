import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier';

const VENDOR_SDK_PATTERNS = [
  '@google/genai',
  '@google/genai/*',
  '@google/generative-ai',
  '@google/generative-ai/*',
  'openai',
  'openai/*',
  '@anthropic-ai/sdk',
  '@anthropic-ai/sdk/*',
  '@ai-sdk/*',
  'ai',
  'livekit-client',
  '@livekit/*',
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: VENDOR_SDK_PATTERNS,
              message:
                'Vendor model SDKs may only be imported inside src/lib/model/providers or src/lib/voice/providers. Import getModel from @/lib/model or createVoiceSession from @/lib/voice instead.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/lib/model/providers/**', 'src/lib/voice/providers/**'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);

export default eslintConfig;
