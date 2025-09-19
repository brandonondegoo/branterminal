/**
 * Provider aggregation and orchestration
 */
import { Provider, ProviderName, ProviderResult, ScanSummary, Verdict } from './types';
import RugCheckProvider from './rugcheck';
import BirdeyeProvider from './birdeye';
import HeliusProvider from './helius';
import SolscanProvider from './solscan';

// All available providers
const providers: Provider[] = [
  RugCheckProvider,
  BirdeyeProvider,
  HeliusProvider,
  SolscanProvider
];

// Simple in-memory cache
interface CacheEntry {
  timestamp: number;
  summary: ScanSummary;
}

// Cache expiration time (5 minutes)
const CACHE_TTL_MS = 5 * 60 * 1000;

// In-memory cache for scan results
const scanCache = new Map<string, CacheEntry>();

/**
 * Get all currently enabled providers
 * @returns Promise resolving to array of enabled providers
 */
async function getEnabledProviders(): Promise<Provider[]> {
  const enabledProviders: Provider[] = [];
  
  for (const provider of providers) {
    try {
      const isEnabled = await provider.enabled();
      if (isEnabled) {
        enabledProviders.push(provider);
      }
    } catch (error) {
      console.error(`Error checking if provider ${provider.name} is enabled:`, error);
    }
  }
  
  // Ensure we have at least RugCheck (should always be enabled)
  if (enabledProviders.length === 0) {
    enabledProviders.push(RugCheckProvider);
  }
  
  return enabledProviders;
}

/**
 * Calculate the overall verdict based on all provider results
 * Priority: danger > warning > safe > unknown > error
 * @param results Array of provider results
 * @returns The overall verdict
 */
function calculateOverallVerdict(results: ProviderResult[]): Verdict {
  // If no results, return unknown
  if (results.length === 0) {
    return 'unknown';
  }
  
  // Check for danger verdict (highest priority)
  if (results.some(result => result.verdict === 'danger')) {
    return 'danger';
  }
  
  // Check for warning verdict
  if (results.some(result => result.verdict === 'warning')) {
    return 'warning';
  }
  
  // Check for safe verdict
  if (results.some(result => result.verdict === 'safe')) {
    return 'safe';
  }
  
  // Check for unknown verdict
  if (results.some(result => result.verdict === 'unknown')) {
    return 'unknown';
  }
  
  // If all else fails, return error
  return 'error';
}

/**
 * Scan a Solana address using all enabled providers
 * @param address The Solana token address to scan
 * @returns Promise resolving to scan summary with results from all providers
 */
export async function scanAddress(address: string): Promise<ScanSummary> {
  // Normalize the address
  const normalizedAddress = address.trim();
  
  // Check cache first
  const cachedEntry = scanCache.get(normalizedAddress);
  if (cachedEntry && Date.now() - cachedEntry.timestamp < CACHE_TTL_MS) {
    console.log(`Using cached result for ${normalizedAddress}`);
    return cachedEntry.summary;
  }
  
  // Get all enabled providers
  const enabledProviders = await getEnabledProviders();
  
  // Run all scans in parallel
  const scanPromises = enabledProviders.map(provider => {
    return provider.scan(normalizedAddress)
      .catch(error => {
        console.error(`Error scanning with provider ${provider.name}:`, error);
        return {
          provider: provider.name,
          verdict: 'error' as Verdict,
          reason: `Error: ${error instanceof Error ? error.message : String(error)}`
        };
      });
  });
  
  // Wait for all scans to complete
  const results = await Promise.all(scanPromises);
  
  // Calculate overall verdict
  const overall = calculateOverallVerdict(results);
  
  // Create summary
  const summary: ScanSummary = {
    address: normalizedAddress,
    overall,
    results
  };
  
  // Cache the result
  scanCache.set(normalizedAddress, {
    timestamp: Date.now(),
    summary
  });
  
  return summary;
}

/**
 * Clear the scan cache
 */
export function clearScanCache(): void {
  scanCache.clear();
}

/**
 * Get all available providers
 */
export function getAllProviders(): Provider[] {
  return [...providers];
}

/**
 * Export individual providers for direct access
 */
export {
  RugCheckProvider,
  BirdeyeProvider,
  HeliusProvider,
  SolscanProvider
};
