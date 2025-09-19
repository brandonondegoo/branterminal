/**
 * RugCheck provider implementation for honeypot detection
 */
import { Provider, ProviderName, ProviderResult, Verdict } from './types';

/**
 * Interface for RugCheck API response
 */
interface RugCheckResponse {
  // Whether the token is flagged as a honeypot
  honeypot?: boolean;
  // Risk score (0-100, lower is riskier)
  score?: number;
  // Additional details about the token
  details?: {
    name?: string;
    symbol?: string;
    [key: string]: any;
  };
  // Error message if any
  error?: string;
  // Any additional fields from the API
  [key: string]: any;
}

/**
 * Maps RugCheck API response to a verdict
 */
function mapToVerdict(response: RugCheckResponse): Verdict {
  // Direct honeypot flag takes precedence
  if (response.honeypot === true) {
    return 'danger';
  }
  
  // Use score if available
  if (typeof response.score === 'number') {
    if (response.score < 30) return 'danger';
    if (response.score < 70) return 'warning';
    return 'safe';
  }
  
  // If we have details but no clear verdict signals, assume warning
  if (response.details && Object.keys(response.details).length > 0) {
    return 'warning';
  }
  
  // Not enough information
  return 'unknown';
}

/**
 * RugCheck provider implementation
 */
const RugCheckProvider: Provider = {
  name: 'rugcheck' as ProviderName,
  
  async enabled(): Promise<boolean> {
    // RugCheck is always enabled as it uses public API
    return true;
  },
  
  async scan(address: string): Promise<ProviderResult> {
    // Base result with error verdict in case something goes wrong
    const baseResult: ProviderResult = {
      provider: 'rugcheck',
      verdict: 'error',
      reason: 'Failed to scan token',
      link: `https://rugcheck.xyz/tokens/${address}`
    };
    
    try {
      // Validate address format
      if (!address || typeof address !== 'string' || address.length < 32) {
        return {
          ...baseResult,
          reason: 'Invalid Solana address format'
        };
      }
      
      // Fetch from RugCheck API
      const response = await fetch(`https://api.rugcheck.xyz/v1/tokens/${address}`);
      
      // Handle non-200 responses
      if (!response.ok) {
        return {
          ...baseResult,
          reason: `API returned ${response.status}: ${response.statusText}`
        };
      }
      
      // Parse response
      const data: RugCheckResponse = await response.json();
      
      // Handle API-level errors
      if (data.error) {
        return {
          ...baseResult,
          reason: `API error: ${data.error}`
        };
      }
      
      // Map response to verdict
      const verdict = mapToVerdict(data);
      
      // Construct reason based on available data
      let reason = '';
      if (data.honeypot === true) {
        reason = 'Token is flagged as a honeypot';
      } else if (typeof data.score === 'number') {
        reason = `Risk score: ${data.score}/100`;
        if (data.details?.name) {
          reason += ` for ${data.details.name}`;
          if (data.details?.symbol) {
            reason += ` (${data.details.symbol})`;
          }
        }
      }
      
      // Return the result
      return {
        provider: 'rugcheck',
        verdict,
        reason: reason || 'Analysis complete',
        link: `https://rugcheck.xyz/tokens/${address}`,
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

export default RugCheckProvider;
