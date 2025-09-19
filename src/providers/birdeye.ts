/**
 * Birdeye provider implementation for honeypot detection
 */
import { Provider, ProviderName, ProviderResult, Verdict } from './types';

// Storage keys
const BIRDEYE_ENABLED_KEY = 'birdeye-enabled';
const BIRDEYE_API_KEY = 'birdeye-api-key';

// Liquidity thresholds (in USD)
const DANGER_LIQUIDITY_THRESHOLD = 5000;  // $5k or less is dangerous
const WARNING_LIQUIDITY_THRESHOLD = 20000; // $20k or less is suspicious

/**
 * Interface for Birdeye API response
 */
interface BirdeyeResponse {
  success?: boolean;
  data?: {
    mintAddress?: string;
    symbol?: string;
    name?: string;
    decimals?: number;
    liquidity?: number;
    volume24h?: number;
    price?: number;
    tokenAuthority?: string;
    freezeAuthority?: string;
    supply?: {
      total?: number;
      circulating?: number;
    };
    isVerified?: boolean;
    tradingEnabled?: boolean;
    // Additional fields that might be useful
    [key: string]: any;
  };
  error?: string;
}

/**
 * Maps Birdeye API response to a verdict
 */
function mapToVerdict(response: BirdeyeResponse): { verdict: Verdict; reason: string } {
  // Check for API-level errors
  if (!response.success || response.error) {
    return { 
      verdict: 'error', 
      reason: response.error || 'API returned unsuccessful response' 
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
  
  // Critical red flags
  if (data.tradingEnabled === false) {
    return { 
      verdict: 'danger', 
      reason: 'Trading is disabled for this token' 
    };
  }
  
  // Check liquidity
  if (typeof data.liquidity === 'number') {
    if (data.liquidity <= DANGER_LIQUIDITY_THRESHOLD) {
      return { 
        verdict: 'danger', 
        reason: `Very low liquidity: $${data.liquidity.toLocaleString()}` 
      };
    }
    
    if (data.liquidity <= WARNING_LIQUIDITY_THRESHOLD) {
      return { 
        verdict: 'warning', 
        reason: `Low liquidity: $${data.liquidity.toLocaleString()}` 
      };
    }
  } else {
    // No liquidity data is suspicious
    return { 
      verdict: 'warning', 
      reason: 'No liquidity data available' 
    };
  }
  
  // Check for other suspicious indicators
  const suspiciousFactors = [];
  
  if (data.isVerified === false) {
    suspiciousFactors.push('Unverified token');
  }
  
  if (data.volume24h !== undefined && data.volume24h < 1000) {
    suspiciousFactors.push('Very low 24h trading volume');
  }
  
  // Authority checks
  if (data.tokenAuthority) {
    suspiciousFactors.push('Token authority is still active (not renounced)');
  }
  
  if (data.freezeAuthority) {
    suspiciousFactors.push('Freeze authority is still active');
  }
  
  // If we have suspicious factors, return warning
  if (suspiciousFactors.length > 0) {
    return {
      verdict: 'warning',
      reason: suspiciousFactors.join('; ')
    };
  }
  
  // If we got here, the token seems safe
  return {
    verdict: 'safe',
    reason: `Token appears legitimate with $${data.liquidity?.toLocaleString() || 'unknown'} liquidity`
  };
}

/**
 * Birdeye provider implementation
 */
const BirdeyeProvider: Provider = {
  name: 'birdeye' as ProviderName,
  
  async enabled(): Promise<boolean> {
    return new Promise((resolve) => {
      chrome.storage.local.get([BIRDEYE_ENABLED_KEY, BIRDEYE_API_KEY], (result) => {
        // Provider is enabled if both the enabled flag is true and an API key exists
        resolve(result[BIRDEYE_ENABLED_KEY] === true && 
                typeof result[BIRDEYE_API_KEY] === 'string' && 
                result[BIRDEYE_API_KEY].length > 0);
      });
    });
  },
  
  async scan(address: string): Promise<ProviderResult> {
    // Base result with error verdict in case something goes wrong
    const baseResult: ProviderResult = {
      provider: 'birdeye',
      verdict: 'error',
      reason: 'Failed to scan token',
      link: `https://birdeye.so/token/${address}`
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
        chrome.storage.local.get([BIRDEYE_API_KEY], (result) => {
          resolve(result[BIRDEYE_API_KEY] as string | undefined);
        });
      });
      
      // Check if API key exists
      if (!apiKey) {
        return {
          ...baseResult,
          verdict: 'error',
          reason: 'Birdeye API key not found in settings'
        };
      }
      
      // Fetch from Birdeye API
      const response = await fetch(
        `https://public-api.birdeye.so/public/token_metadata?address=${address}`,
        {
          headers: {
            'X-API-KEY': apiKey,
            'Accept': 'application/json'
          }
        }
      );
      
      // Handle non-200 responses
      if (!response.ok) {
        return {
          ...baseResult,
          reason: `API returned ${response.status}: ${response.statusText}`
        };
      }
      
      // Parse response
      const data: BirdeyeResponse = await response.json();
      
      // Map response to verdict
      const { verdict, reason } = mapToVerdict(data);
      
      // Return the result
      return {
        provider: 'birdeye',
        verdict,
        reason,
        link: `https://birdeye.so/token/${address}`,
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

export default BirdeyeProvider;
