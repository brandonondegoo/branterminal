/**
 * Solscan provider implementation for honeypot detection
 */
import { Provider, ProviderName, ProviderResult, Verdict } from './types';

// Storage keys
const SOLSCAN_ENABLED_KEY = 'solscan-enabled';
const SOLSCAN_API_KEY = 'solscan-api-key';

// Thresholds for suspicious tokens
const LOW_HOLDERS_THRESHOLD = 50; // Less than 50 holders is suspicious

/**
 * Interface for Solscan API response
 */
interface SolscanResponse {
  success?: boolean;
  data?: {
    // Token metadata
    mint?: string;
    name?: string;
    symbol?: string;
    decimals?: number;
    // Authority information
    mintAuthority?: string;
    freezeAuthority?: string;
    // Supply information
    supply?: {
      total?: number;
      circulating?: number;
    };
    // Holder information
    holders?: {
      total?: number;
      [key: string]: any;
    };
    // Additional fields
    [key: string]: any;
  };
  error?: string;
  // Additional fields
  [key: string]: any;
}

/**
 * Maps Solscan API response to a verdict
 */
function mapToVerdict(response: SolscanResponse): { verdict: Verdict; reason: string } {
  // Check for API-level errors
  if (response.error) {
    return { 
      verdict: 'error', 
      reason: `API error: ${response.error}` 
    };
  }
  
  // Check if we have data
  if (!response.data) {
    return { 
      verdict: 'unknown', 
      reason: 'No token data available' 
    };
  }
  
  const data = response.data;
  
  // Collect suspicious factors
  const suspiciousFactors = [];
  
  // Check for mint authority (not renounced)
  if (data.mintAuthority) {
    suspiciousFactors.push('Mint authority is still active (not renounced)');
  }
  
  // Check for freeze authority
  if (data.freezeAuthority) {
    suspiciousFactors.push('Freeze authority is still active');
  }
  
  // Check number of holders
  if (data.holders && typeof data.holders.total === 'number') {
    if (data.holders.total < LOW_HOLDERS_THRESHOLD) {
      suspiciousFactors.push(`Very few holders (${data.holders.total})`);
    }
  } else {
    // No holder data is slightly suspicious
    suspiciousFactors.push('No holder data available');
  }
  
  // If we have suspicious factors, return warning
  if (suspiciousFactors.length > 0) {
    return {
      verdict: 'warning',
      reason: suspiciousFactors.join('; ')
    };
  }
  
  // If we got here and have sufficient data, the token seems safe
  if (data.name && data.symbol && data.supply) {
    return {
      verdict: 'safe',
      reason: 'Token appears legitimate based on available data'
    };
  }
  
  // Not enough information to make a determination
  return {
    verdict: 'unknown',
    reason: 'Limited data available for analysis'
  };
}

/**
 * Solscan provider implementation
 */
const SolscanProvider: Provider = {
  name: 'solscan' as ProviderName,
  
  async enabled(): Promise<boolean> {
    return new Promise((resolve) => {
      chrome.storage.local.get([SOLSCAN_ENABLED_KEY, SOLSCAN_API_KEY], (result) => {
        // Provider is enabled if both the enabled flag is true and an API key exists
        resolve(result[SOLSCAN_ENABLED_KEY] === true && 
                typeof result[SOLSCAN_API_KEY] === 'string' && 
                result[SOLSCAN_API_KEY].length > 0);
      });
    });
  },
  
  async scan(address: string): Promise<ProviderResult> {
    // Base result with error verdict in case something goes wrong
    const baseResult: ProviderResult = {
      provider: 'solscan',
      verdict: 'error',
      reason: 'Failed to scan token',
      link: `https://solscan.io/token/${address}`
    };
    
    try {
      // Validate address format
      if (!address || typeof address !== 'string' || address.length < 32) {
        return {
          ...baseResult,
          reason: 'Invalid Solana address format'
        };
      }
      
      // Get API key from storage
      const apiKey = await new Promise<string | undefined>((resolve) => {
        chrome.storage.local.get([SOLSCAN_API_KEY], (result) => {
          resolve(result[SOLSCAN_API_KEY] as string | undefined);
        });
      });
      
      // Check if API key exists
      if (!apiKey) {
        return {
          ...baseResult,
          verdict: 'error',
          reason: 'Solscan API key not found in settings'
        };
      }
      
      // Prepare headers - try both formats as mentioned in requirements
      const headers: Record<string, string> = {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      };
      
      // Add API key with both possible header names
      headers['token'] = apiKey;
      headers['X-API-KEY'] = apiKey;
      
      // Fetch from Solscan API
      const response = await fetch(
        `https://api.solscan.io/token/meta?tokenAddress=${address}`,
        { headers }
      );
      
      // Handle non-200 responses
      if (!response.ok) {
        return {
          ...baseResult,
          reason: `API returned ${response.status}: ${response.statusText}`
        };
      }
      
      // Parse response
      const data: SolscanResponse = await response.json();
      
      // Map response to verdict
      const { verdict, reason } = mapToVerdict(data);
      
      // Return the result
      return {
        provider: 'solscan',
        verdict,
        reason,
        link: `https://solscan.io/token/${address}`,
        raw: data
      };
    } catch (error) {
      // Handle any unexpected errors
      return {
        ...baseResult,
        reason: `Error: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }
};

export default SolscanProvider;
