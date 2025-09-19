/**
 * Type definitions for honeypot detection providers
 */

/**
 * Supported provider names
 */
export type ProviderName = 'rugcheck' | 'birdeye' | 'helius' | 'solscan';

/**
 * Possible verdict states for token analysis
 * - safe: Token passes all checks and appears legitimate
 * - warning: Token has some suspicious characteristics but isn't confirmed malicious
 * - danger: Token is likely a honeypot or has serious red flags
 * - unknown: Not enough data to determine status
 * - error: Provider failed to analyze the token
 */
export type Verdict = 'safe' | 'warning' | 'danger' | 'unknown' | 'error';

/**
 * Result from a single provider's scan
 */
export interface ProviderResult {
  /** The provider that generated this result */
  provider: ProviderName;
  
  /** The verdict on whether the token is a honeypot */
  verdict: Verdict;
  
  /** Optional explanation of the verdict */
  reason?: string;
  
  /** Optional link to provider's detailed analysis */
  link?: string;
  
  /** Optional raw data returned by the provider */
  raw?: any;
}

/**
 * Summary of scan results from all providers
 */
export interface ScanSummary {
  /** The Solana address that was scanned */
  address: string;
  
  /** The overall verdict based on all provider results */
  overall: Verdict;
  
  /** Results from individual providers */
  results: ProviderResult[];
}

/**
 * Interface that all providers must implement
 */
export interface Provider {
  /** Provider name identifier */
  name: ProviderName;
  
  /** 
   * Check if this provider is enabled
   * @returns Promise resolving to boolean indicating if provider is enabled
   */
  enabled: () => Promise<boolean>;
  
  /**
   * Scan a Solana address for honeypot characteristics
   * @param address The Solana token address to scan
   * @returns Promise resolving to the scan result
   */
  scan: (address: string) => Promise<ProviderResult>;
}
