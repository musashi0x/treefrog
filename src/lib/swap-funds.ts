import { SOL_MINT, USDC_MINT } from './types';

/**
 * Jupiter builds no transaction for a wallet that cannot cover the trade; it answers
 * `errorCode: 1`, "Insufficient funds", and nothing more. That reads like a fault in the
 * app, and it is no help to a visitor whose wallet shows a balance on testnet or devnet,
 * where swaps do not exist. So we spell out what is short, how much, and where.
 */

/** Jupiter's own code for "the wallet cannot cover this trade". */
export const JUPITER_INSUFFICIENT_FUNDS_CODE = 1;

export function isInsufficientFundsReply(reply: {
  errorCode?: number | string;
  errorMessage?: string;
  error?: string;
}): boolean {
  return (
    Number(reply.errorCode) === JUPITER_INSUFFICIENT_FUNDS_CODE ||
    /insufficient funds/i.test(`${reply.errorMessage ?? ''} ${reply.error ?? ''}`)
  );
}

function formatUnits(amountRaw: string, decimals: number, maxFractionDigits: number): string {
  const value = Number(amountRaw) / 10 ** decimals;
  return Number.isFinite(value)
    ? value.toLocaleString('en-US', { maximumFractionDigits: maxFractionDigits })
    : amountRaw;
}

const NETWORK_NOTE = 'Swaps run on Solana mainnet only: testnet and devnet balances do not count.';

export function insufficientFundsMessage(params: {
  inputMint: string;
  amountRaw: string;
}): string {
  const { inputMint, amountRaw } = params;

  if (inputMint === USDC_MINT) {
    return `Not enough USDC in this wallet: this trade needs ${formatUnits(amountRaw, 6, 2)} USDC on Solana mainnet. ${NETWORK_NOTE}`;
  }
  if (inputMint === SOL_MINT) {
    return `Not enough SOL in this wallet: this trade needs ${formatUnits(amountRaw, 9, 4)} SOL on Solana mainnet, plus a little more for network fees. ${NETWORK_NOTE}`;
  }
  return `This wallet does not hold enough of this token on Solana mainnet to sell that amount. ${NETWORK_NOTE}`;
}
