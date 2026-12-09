import { defineConfig } from 'vocs';
import pkg from './package.json';

const defaultBaseUrl = 'https://cofhesdk.fhenix.io';

// eslint-disable-next-line turbo/no-undeclared-env-vars
const envBaseUrl = process.env.VOCS_BASE_URL;

const baseUrl = (envBaseUrl || defaultBaseUrl).replace(/\/+$/, '');

// Vocs generates the og:image via https://vocs.dev/api/og.
// Use the version of the logo that renders correctly on the OG card background.
const ogLogoUrl = `${baseUrl}/fhenix-logo-on-dark.svg`;

const ogImageUrl = {
  '/': `https://vocs.dev/api/og?logo=${encodeURIComponent(ogLogoUrl)}&title=%title&description=%description`,
};

export default defineConfig({
  baseUrl,
  iconUrl: '/favicon.png',
  // logoUrl: {
  //   light: '/fhenix-logo-on-light.svg',
  //   dark: '/fhenix-logo-on-dark.svg',
  // },
  twoslash: {
    compilerOptions: {
      // ModuleResolutionKind.Bundler = 100
      // Required so twoslash can resolve package.json `exports` subpaths
      // (e.g. @cofhe/sdk/web, @cofhe/sdk/chains, viem/chains).
      // Without this, twoslash defaults to `node` resolution which ignores
      // the `exports` field, causing every subpath import to resolve as `any`.
      moduleResolution: 100,
    },
  },
  ogImageUrl,
  title: 'Cofhe SDK Docs',
  titleTemplate: '%s - Cofhe SDK',
  description: 'Documentation for the Cofhe SDK',
  rootDir: '.',
  sidebar: {
    '/': [
      {
        text: 'Intro',
        link: '/intro',
      },
      {
        text: 'Quick Start',
        link: '/quick-start',
      },
      {
        text: 'Migrating to 0.7.0',
        link: '/migrating-to-0-7-0',
      },
      {
        text: 'Migrating from `cofhejs`',
        link: '/migrating-from-cofhejs',
      },
      {
        text: 'SDK',
        items: [
          {
            text: 'Client',
            link: '/sdk/client',
          },
          {
            text: 'Encryption',
            items: [
              {
                text: 'Encrypting Inputs',
                link: '/sdk/encrypting-inputs',
              },
              {
                text: 'Writing Encrypted Data to Contract',
                link: '/sdk/writing-encrypted-data-to-contract',
              },
            ],
          },
          {
            text: 'Decryption',
            items: [
              {
                text: 'ACPs',
                link: '/sdk/acp',
              },
              {
                text: 'Share registry internals',
                link: '/sdk/acp-sharing-internals',
              },
              {
                text: 'Decrypting to View',
                link: '/sdk/decrypt-to-view',
              },
              {
                text: 'Decrypting to Transact',
                link: '/sdk/decrypt-to-tx',
              },

              {
                text: 'Writing Decrypt Result to Contract',
                link: '/sdk/writing-decrypt-result-to-contract',
              },
              {
                text: 'Verifying Decrypt Results',
                link: '/sdk/verify-decrypt-result',
              },
            ],
          },
        ],
      },
      {
        text: 'Local Mocks',
        link: '/local-mocks',
      },
      {
        text: 'Hardhat',
        items: [
          {
            text: 'Getting Started',
            link: '/hardhat',
          },
          {
            text: 'Mock Contracts',
            link: '/hardhat/mock-contracts',
          },
          {
            text: 'Client',
            link: '/hardhat/client',
          },
          {
            text: 'Logging',
            link: '/hardhat/logging',
          },
          {
            text: 'Testing',
            link: '/hardhat/testing',
          },
        ],
      },
      {
        text: 'Hardhat 3',
        link: '/hardhat-3',
      },
      {
        text: 'Foundry',
        link: '/foundry',
      },
      {
        text: 'Reference',
        items: [
          {
            text: 'Dictionary',
            link: '/reference/dictionary',
          },
          {
            text: 'EncryptedCounter.sol',
            link: '/reference/encrypted-counter-sol',
          },
          {
            text: 'Decryption Lifecycle',
            link: '/reference/decryption-lifecycle',
          },
          {
            text: 'Sharing Encrypted Values',
            link: '/reference/sharing-encrypted-values',
          },
          {
            text: 'Faster Encryption',
            link: '/reference/faster-encryption',
          },
          {
            text: 'Contract Errors',
            link: '/reference/contract-errors',
          },
        ],
      },
    ],
    '/react': {
      backLink: true,
      items: [
        {
          text: 'Coming Soon',
          link: '/react',
        },
        // The React docs stay out of the public site until finalized; /react/acp is reachable by link.
        // {
        //   text: 'ACPs',
        //   link: '/react/acp',
        // },
      ],
    },
  },
  socials: [
    {
      icon: 'github',
      link: 'https://github.com/fhenixprotocol/cofhesdk',
    },
    {
      icon: 'discord',
      link: 'https://discord.gg/fhenix',
    },
    {
      icon: 'x',
      link: 'https://x.com/fhenix',
    },
  ],
  topNav: [
    { text: 'Docs', link: '/', match: '/' },
    { text: 'React', link: '/react', match: '/react' },
    {
      text: `v${pkg.version}`,
      items: [
        {
          text: 'Changelog',
          link: 'https://github.com/FhenixProtocol/cofhesdk/releases',
        },
      ],
    },
  ],
});
