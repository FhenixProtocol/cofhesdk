import React from 'react';
import { useCofheConnection, useCofheEncrypt } from '@cofhe/react';
import { useCofheContext } from '@cofhe/react/internal';
import { Encryptable } from '@cofhe/sdk';

/** Stand-in for the contract this example would hand the encrypted inputs to. */
const EXAMPLE_CONSUMING_CONTRACT = '0xbeefbeefbeefbeefbeefbeefbeefbeefbeefbeef';

export const HooksExample: React.FC = () => {
  const { client } = useCofheContext();
  const { connectError } = useCofheConnection();

  const {
    stepsState,
    encryptInputsAsync: encrypt,
    data: encryptData,
    error: encryptError,
    isEncrypting: isEncryptingInput,
  } = useCofheEncrypt();

  const isInitialized = useCofheConnection().connected;

  const handleDirectEncryption = async () => {
    try {
      const result = await encrypt({
        items: [Encryptable.uint128(123n)],
        // The contract that will consume the batch - the verifier binds it into the signature.
        consumingContract: EXAMPLE_CONSUMING_CONTRACT,
      });
      console.log('Direct encryption result:', result);
    } catch (err) {
      console.error('Direct encryption error:', err);
    }
  };

  return (
    <div className="space-y-8">
      <pre>{JSON.stringify(stepsState, (_, value) => (typeof value === 'bigint' ? value.toString() : value), 2)}</pre>
      <pre>
        Data: {JSON.stringify(encryptData, (_, value) => (typeof value === 'bigint' ? value.toString() : value), 2)}
      </pre>
      <pre>
        Error: {JSON.stringify(encryptError, (_, value) => (typeof value === 'bigint' ? value.toString() : value), 2)}
      </pre>
      <div>
        <h2 className="text-2xl font-bold mb-4">useCofheEncrypt Hook Usage</h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">
          Examples of using the useCofheEncrypt hook directly for custom encryption workflows.
        </p>
      </div>

      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-semibold mb-3">Client Information</h3>
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg border mb-4">
            <div className="grid grid-cols-3 gap-4">
              <div className="text-center p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                <div className="text-2xl font-bold">{client ? '✅' : '❌'}</div>
                <div className="text-sm text-gray-600 dark:text-gray-400">Client</div>
              </div>

              <div className="text-center p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                <div className="text-2xl font-bold">{isInitialized ? '✅' : '❌'}</div>
                <div className="text-sm text-gray-600 dark:text-gray-400">Initialized</div>
              </div>

              <div className="text-center p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                <div className="text-2xl font-bold">{connectError ? '❌' : '✅'}</div>
                <div className="text-sm text-gray-600 dark:text-gray-400">No Errors</div>
              </div>
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-lg font-semibold mb-3">Direct Encryption</h3>
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg border mb-4">
            <button
              onClick={handleDirectEncryption}
              disabled={!isInitialized || isEncryptingInput}
              className="px-4 py-2 bg-blue-500 text-white rounded-lg disabled:bg-gray-300"
            >
              {isEncryptingInput ? 'Encrypting...' : 'Encrypt Value (123)'}
            </button>
          </div>
        </div>

        {encryptData && (
          <div>
            <h3 className="text-lg font-semibold mb-3">Results</h3>
            <div className="bg-white dark:bg-gray-800 p-6 rounded-lg border">
              <pre className="text-sm overflow-x-auto">
                {JSON.stringify(encryptData, (_, value) => (typeof value === 'bigint' ? value.toString() : value), 2)}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
