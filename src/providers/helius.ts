/**
 * Helius provider implementation for honeypot detection
 */
import { Provider, ProviderName, ProviderResult, Verdict } from './types';

// Storage keys
const HELIUS_ENABLED_KEY = 'helius-enabled';
const HELIUS_API_KEY = 'helius-api-key';

/**
 * Interface for Helius API response
 */
interface HeliusResponse {
  // Array of token metadata objects
  tokens?: TokenMetadata[];
  // Error message if any
  error?: string;
}

/**
 * Interface for token metadata from Helius
 */
interface TokenMetadata {
  // Token mint address
  mint: string;
  // Token standard (e.g., "metaplex")
  standard?: string;
  // Token name
  name?: string;
  // Token symbol
  symbol?: string;
  // Image URL
  image?: string;
  // Token metadata
  metadata?: {
    // Indicates if token metadata is mutable
    mutable?: boolean;
    // Creators of the token
    creators?: Array<{
      address: string;
      share: number;
      verified: boolean;
    }> | null;
    // Collection info if part of a collection
    collection?: {
      name?: string;
      family?: string;
    };
    // Additional metadata fields
    [key: string]: any;
  };
  // Additional fields
  [key: string]: any;
}

/**
 * Maps Helius API response to a verdict
 */
function mapToVerdict(response: HeliusResponse, address: string): { verdict: Verdict; reason: string } {
  // Check for API-level errors
  if (response.error) {
    return { 
      verdict: 'error', 
      reason: `API error: ${response.error}` 
    };
  }
  
  // Check if we have tokens data
  if (!response.tokens || response.tokens.length === 0) {
    return { 
      verdict: 'unknown', 
      reason: 'No token metadata available' 
    };
  }
  
  // Find the token metadata for our address
  const tokenMetadata = response.tokens.find(token => token.mint === address);
  
  if (!tokenMetadata) {
    return { 
      verdict: 'unknown', 
      reason: 'Token not found in response' 
    };
  }
  
  // Collect suspicious factors
  const suspiciousFactors = [];
  
  // Check if metadata exists
  if (!tokenMetadata.metadata) {
    return { 
      verdict: 'warning', 
      reason: 'No metadata found for token' 
    };
  }
  
  // Check if token is mutable
  if (tokenMetadata.metadata.mutable === true) {
    suspiciousFactors.push('Token metadata is mutable');
  }
  
  // Check creators
  const creators = tokenMetadata.metadata.creators;
  if (!creators || creators.length === 0) {
    suspiciousFactors.push('No creators specified');
  } else {
    // Check if any creators are unverified
    const unverifiedCreators = creators.filter(creator => !creator.verified);
    if (unverifiedCreators.length > 0) {
      suspiciousFactors.push(`${unverifiedCreators.length} unverified creators`);
    }
    
    // Check if a single creator has 100% share (common in rug pulls)
    if (creators.length === 1 && creators[0].share === 100) {
      suspiciousFactors.push('Single creator with 100% share');
    }
  }
  
  // Check for suspicious or missing symbol
  if (!tokenMetadata.symbol) {
    suspiciousFactors.push('Missing token symbol');
  } else if (tokenMetadata.symbol.length > 10) {
    suspiciousFactors.push('Unusually long token symbol');
  }
  
  // Check for suspicious or missing name
  if (!tokenMetadata.name) {
    suspiciousFactors.push('Missing token name');
  }
  
  // If standard is not recognized
  if (!tokenMetadata.standard || tokenMetadata.standard !== 'metaplex') {
    suspiciousFactors.push('Non-standard token format');
  }
  
  // If we have suspicious factors, return warning
  if (suspiciousFactors.length > 0) {
    return {
      verdict: 'warning',
      reason: suspiciousFactors.join('; ')
    };
  }
  
  // If we got here, the token seems safe based on metadata
  return {
    verdict: 'safe',
    reason: 'Token metadata appears legitimate'
  };
}

/**
 * Helius provider implementation
 */
const HeliusProvider: Provider = {
  name: 'helius' as ProviderName,
  
  async enabled(): Promise<boolean> {
    return new Promise((resolve) => {
      chrome.storage.local.get([HELIUS_ENABLED_KEY, HELIUS_API_KEY], (result) => {
        // Provider is enabled if both the enabled flag is true and an API key exists
        resolve(result[HELIUS_ENABLED_KEY] === true && 
                typeof result[HELIUS_API_KEY] === 'string' && 
                result[HELIUS_API_KEY].length > 0);
      });
    });
  },
  
  async scan(address: string): Promise<ProviderResult> {
    // Base result with error verdict in case something goes wrong
    const baseResult: ProviderResult = {
      provider: 'helius',
      verdict: 'error',
      reason: 'Failed to scan token',
      link: `https://explorer.solana.com/address/${address}`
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
        chrome.storage.local.get([HELIUS_API_KEY], (result) => {
          resolve(result[HELIUS_API_KEY] as string | undefined);
        });
      });
      
      // Check if API key exists
      if (!apiKey) {
        return {
          ...baseResult,
          verdict: 'error',
          reason: 'Helius API key not found in settings'
        };
      }
      
      // Fetch from Helius API
      const response = await fetch(
        `https://api.helius.xyz/v0/tokens/metadata?api-key=${apiKey}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            mintAccounts: [address]
          })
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
      const data: HeliusResponse = await response.json();
      
      // Map response to verdict
      const { verdict, reason } = mapToVerdict(data, address);
      
      // Return the result
      return {
        provider: 'helius',
        verdict,
        reason,
        link: `https://explorer.solana.com/address/${address}`,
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

export default HeliusProvider;
