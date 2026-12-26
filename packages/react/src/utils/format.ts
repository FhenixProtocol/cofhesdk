import BigNumber from 'bignumber.js';

export type TokenFormatOutput = {
  /** Raw balance in smallest unit (bigint) */
  wei: bigint;
  /** Numeric balance value */
  unit: BigNumber;
  /** Formatted balance string */
  formatted: string;
};

export function formatTokenAmount(amount: bigint, decimals: number, displayDecimals?: number): TokenFormatOutput {
  const amountBN = new BigNumber(amount).dividedBy(10 ** decimals);
  return {
    wei: amount,
    unit: amountBN,
    formatted:
      displayDecimals === undefined
        ? amountBN.toFixed() // the only precise way, without parseFloat
        : removeTrailingZeros(amountBN.toFixed(displayDecimals)),
  };
}

// only fractional zeros are trailing, "100" must stay "100"
function removeTrailingZeros(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}

export function unitToWei(amount: string, decimals: number): bigint {
  return BigInt(new BigNumber(amount).multipliedBy(10 ** decimals).toFixed(0));
}

/**
 * Round a human-entered amount string down to at most `decimals` fractional digits.
 * Non-numeric input is returned unchanged.
 */
export function quantizeAmount(amount: string, decimals: number): string {
  const amountBN = new BigNumber(amount);
  if (!amountBN.isFinite()) return amount;
  return amountBN.decimalPlaces(decimals, BigNumber.ROUND_FLOOR).toFixed();
}

export function formatUsdAmount(amount: number | BigNumber, displayDecimals: number = 2): string {
  const amountBN = BigNumber.isBigNumber(amount) ? amount : new BigNumber(amount);
  return `$${amountBN.toFormat(displayDecimals)}`;
}
