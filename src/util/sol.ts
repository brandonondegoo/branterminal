/**
 * Utility functions for working with Solana addresses
 */

// Base58 character set (excludes 0, O, I, l for readability)
const BASE58_REGEX = /^[123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]+$/;

// Typical Solana address length range
const MIN_ADDRESS_LENGTH = 32;
const MAX_ADDRESS_LENGTH = 44;

// Common prefixes that might appear before Solana addresses
const ADDRESS_PREFIXES = [
  'solana:',
  'sol:',
  'https://solscan.io/token/',
  'https://solscan.io/account/',
  'https://explorer.solana.com/address/',
  'https://birdeye.so/token/'
];

/**
 * Extracts strings that look like Solana addresses from text
 * @param text The text to scan for potential Solana addresses
 * @returns Array of unique strings that match Solana address pattern
 */
export function extractCandidateAddresses(text: string): string[] {
  if (!text || typeof text !== 'string') {
    return [];
  }

  // Split text by common separators and filter for potential addresses
  const words = text.split(/[\s,;"'<>()[\]{}=+\-*/\\|]+/);
  
  // Filter words that could be addresses and normalize them
  const candidates = words
    .map(word => normalizeAddress(word))
    .filter(word => isProbablySolanaAddress(word));
  
  // Return unique addresses only
  return [...new Set(candidates)];
}

/**
 * Checks if a string matches the pattern of a Solana address
 * @param s The string to check
 * @returns True if the string is likely a Solana address
 */
export function isProbablySolanaAddress(s: string): boolean {
  if (!s || typeof s !== 'string') {
    return false;
  }
  
  // Check length and character set
  return (
    s.length >= MIN_ADDRESS_LENGTH && 
    s.length <= MAX_ADDRESS_LENGTH && 
    BASE58_REGEX.test(s)
  );
}

/**
 * Normalizes a potential Solana address by removing common prefixes and trimming
 * @param s The string to normalize
 * @returns Normalized address string
 */
export function normalizeAddress(s: string): string {
  if (!s || typeof s !== 'string') {
    return '';
  }
  
  // Trim whitespace
  let normalized = s.trim();
  
  // Remove common prefixes
  for (const prefix of ADDRESS_PREFIXES) {
    if (normalized.toLowerCase().startsWith(prefix)) {
      normalized = normalized.substring(prefix.length);
      break; // Only remove one prefix
    }
  }
  
  // Remove any trailing slashes or query parameters
  if (normalized.includes('/')) {
    normalized = normalized.split('/')[0];
  }
  
  if (normalized.includes('?')) {
    normalized = normalized.split('?')[0];
  }
  
  return normalized.trim();
}

/**
 * Shortens an address for display purposes
 * @param address The address to shorten
 * @param startChars Number of characters to keep at the start
 * @param endChars Number of characters to keep at the end
 * @returns Shortened address with ellipsis in the middle
 */
export function shortenAddress(
  address: string,
  startChars: number = 4,
  endChars: number = 4
): string {
  if (!address || address.length <= startChars + endChars + 3) {
    return address || '';
  }
  
  return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
}
