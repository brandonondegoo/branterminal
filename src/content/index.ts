/**
 * Content script for Axiom and Padre trading platforms
 * Scans the page for Solana addresses and adds badges indicating honeypot status
 */
import { extractCandidateAddresses, isProbablySolanaAddress, shortenAddress } from '../util/sol';
import { Verdict } from '../providers/types';

// CSS classes for badges
const BADGE_CLASS = 'sol-honeypot-badge';
const BADGE_CLASSES: Record<Verdict, string> = {
  'safe': 'sol-honeypot-badge-safe',
  'warning': 'sol-honeypot-badge-warning',
  'danger': 'sol-honeypot-badge-danger',
  'unknown': 'sol-honeypot-badge-unknown',
  'error': 'sol-honeypot-badge-error'
};

// Badge text for different verdicts
const BADGE_TEXT: Record<Verdict, string> = {
  'safe': 'Safe',
  'warning': 'Warn',
  'danger': 'Risk',
  'unknown': '?',
  'error': 'Error'
};

// Badge colors for different verdicts
const BADGE_COLORS: Record<Verdict, string> = {
  'safe': '#14F195',     // Green
  'warning': '#FFD700',  // Yellow
  'danger': '#FF5252',   // Red
  'unknown': '#888888',  // Gray
  'error': '#888888'     // Gray
};

// Cache of scanned addresses on this page
interface AddressCache {
  [address: string]: {
    verdict: Verdict;
    timestamp: number;
  };
}

// Global cache
const addressCache: AddressCache = {};

// Cache expiration time (5 minutes)
const CACHE_TTL_MS = 5 * 60 * 1000;

// Set of nodes we've already processed
const processedNodes = new WeakSet<Node>();

// Set of addresses we're currently scanning
const pendingScans = new Set<string>();

// Debounce timer for scanning
let scanDebounceTimer: number | null = null;

/**
 * Injects CSS styles for badges
 */
function injectStyles(): void {
  const style = document.createElement('style');
  style.textContent = `
    .${BADGE_CLASS} {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-left: 4px;
      padding: 2px 6px;
      border-radius: 10px;
      font-size: 10px;
      font-weight: bold;
      color: white;
      cursor: pointer;
      user-select: none;
      vertical-align: middle;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, sans-serif;
    }
    
    .${BADGE_CLASSES.safe} {
      background-color: ${BADGE_COLORS.safe};
    }
    
    .${BADGE_CLASSES.warning} {
      background-color: ${BADGE_COLORS.warning};
    }
    
    .${BADGE_CLASSES.danger} {
      background-color: ${BADGE_COLORS.danger};
    }
    
    .${BADGE_CLASSES.unknown} {
      background-color: ${BADGE_COLORS.unknown};
    }
    
    .${BADGE_CLASSES.error} {
      background-color: ${BADGE_COLORS.error};
    }
    
    .sol-honeypot-tooltip {
      position: absolute;
      z-index: 9999;
      background-color: #121212;
      color: white;
      padding: 8px 12px;
      border-radius: 4px;
      font-size: 12px;
      max-width: 250px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.2);
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.2s;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, sans-serif;
    }
    
    .sol-honeypot-tooltip.visible {
      opacity: 1;
    }
  `;
  document.head.appendChild(style);
}

/**
 * Creates a badge element for an address
 * @param address The Solana address
 * @param verdict The verdict for the address
 * @param reason Optional reason for the verdict
 * @returns The badge element
 */
function createBadge(address: string, verdict: Verdict, reason?: string): HTMLSpanElement {
  const badge = document.createElement('span');
  badge.className = `${BADGE_CLASS} ${BADGE_CLASSES[verdict]}`;
  badge.textContent = BADGE_TEXT[verdict];
  badge.title = reason || `${verdict.charAt(0).toUpperCase() + verdict.slice(1)} token`;
  badge.dataset.address = address;
  
  // Add tooltip functionality
  badge.addEventListener('mouseenter', (e) => {
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    
    const tooltip = document.createElement('div');
    tooltip.className = 'sol-honeypot-tooltip';
    tooltip.textContent = reason || `${verdict.charAt(0).toUpperCase() + verdict.slice(1)} token: ${shortenAddress(address)}`;
    document.body.appendChild(tooltip);
    
    // Position the tooltip
    tooltip.style.left = `${rect.left + rect.width / 2 - tooltip.offsetWidth / 2}px`;
    tooltip.style.top = `${rect.bottom + 8}px`;
    
    // Show the tooltip
    setTimeout(() => {
      tooltip.classList.add('visible');
    }, 10);
    
    // Store tooltip reference
    badge.dataset.tooltipId = `tooltip-${Date.now()}`;
    tooltip.id = badge.dataset.tooltipId;
  });
  
  badge.addEventListener('mouseleave', (e) => {
    const target = e.currentTarget as HTMLElement;
    if (target.dataset.tooltipId) {
      const tooltip = document.getElementById(target.dataset.tooltipId);
      if (tooltip) {
        tooltip.classList.remove('visible');
        setTimeout(() => {
          tooltip.remove();
        }, 200);
      }
    }
  });
  
  // Add click handler to open popup with details
  badge.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    
    // Send message to background to open popup with this address
    chrome.runtime.sendMessage({
      type: 'scan',
      address
    });
  });
  
  return badge;
}

/**
 * Checks if a node should be ignored for scanning
 * @param node The node to check
 * @returns True if the node should be ignored
 */
function shouldIgnoreNode(node: Node): boolean {
  // Skip if already processed
  if (processedNodes.has(node)) {
    return true;
  }
  
  // Skip if not an element
  if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.TEXT_NODE) {
    return true;
  }
  
  // Skip script, style, and SVG elements
  if (node.nodeType === Node.ELEMENT_NODE) {
    const element = node as Element;
    const tagName = element.tagName.toLowerCase();
    
    // Skip inputs and textareas
    if (tagName === 'input' || tagName === 'textarea') {
      return true;
    }
    
    // Skip script and style tags
    if (tagName === 'script' || tagName === 'style' || tagName === 'svg') {
      return true;
    }
    
    // Skip elements with contenteditable
    if (element.hasAttribute('contenteditable')) {
      return true;
    }
    
    // Skip our own badges
    if (element.classList.contains(BADGE_CLASS)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Processes a text node to find and badge Solana addresses
 * @param textNode The text node to process
 */
function processTextNode(textNode: Text): void {
  // Skip if already processed or if parent should be ignored
  if (shouldIgnoreNode(textNode) || shouldIgnoreNode(textNode.parentElement!)) {
    return;
  }
  
  // Mark as processed
  processedNodes.add(textNode);
  
  const text = textNode.nodeValue || '';
  const addresses = extractCandidateAddresses(text);
  
  if (addresses.length === 0) {
    return;
  }
  
  // We found addresses, replace the text node with elements
  const fragment = document.createDocumentFragment();
  let lastIndex = 0;
  
  // For each address, split the text and insert badges
  for (const address of addresses) {
    // Find the address in the original text
    const addressIndex = text.indexOf(address, lastIndex);
    if (addressIndex === -1) continue;
    
    // Add text before the address
    if (addressIndex > lastIndex) {
      fragment.appendChild(document.createTextNode(text.substring(lastIndex, addressIndex)));
    }
    
    // Add the address as a span
    const addressSpan = document.createElement('span');
    addressSpan.textContent = address;
    addressSpan.style.wordBreak = 'break-all';
    fragment.appendChild(addressSpan);
    
    // Check if we already have a verdict for this address
    const cached = addressCache[address];
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      // Add badge with cached verdict
      const badge = createBadge(address, cached.verdict);
      fragment.appendChild(badge);
    } else {
      // Add placeholder badge and queue for scanning
      const badge = createBadge(address, 'unknown');
      fragment.appendChild(badge);
      queueAddressForScanning(address, badge);
    }
    
    lastIndex = addressIndex + address.length;
  }
  
  // Add remaining text
  if (lastIndex < text.length) {
    fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
  }
  
  // Replace the original text node with our fragment
  textNode.parentNode!.replaceChild(fragment, textNode);
}

/**
 * Queues an address for scanning
 * @param address The Solana address to scan
 * @param badge The badge element to update
 */
function queueAddressForScanning(address: string, badge: HTMLSpanElement): void {
  // Skip if already pending
  if (pendingScans.has(address)) {
    return;
  }
  
  // Add to pending set
  pendingScans.add(address);
  
  // Debounce scanning to avoid too many requests
  if (scanDebounceTimer !== null) {
    clearTimeout(scanDebounceTimer);
  }
  
  scanDebounceTimer = window.setTimeout(() => {
    // Scan all pending addresses
    const addressesToScan = Array.from(pendingScans);
    pendingScans.clear();
    
    // Scan each address
    for (const addr of addressesToScan) {
      scanAddress(addr);
    }
  }, 300);
}

/**
 * Scans an address for honeypot characteristics
 * @param address The Solana address to scan
 */
function scanAddress(address: string): void {
  // Send message to background script to scan the address
  chrome.runtime.sendMessage(
    { type: 'scan', address },
    (response) => {
      // Check if we got a valid response
      if (!response || response.error) {
        console.error('Error scanning address:', response?.error || 'Unknown error');
        updateAddressBadges(address, 'error', response?.error || 'Failed to scan');
        return;
      }
      
      // Update the cache
      addressCache[address] = {
        verdict: response.overall,
        timestamp: Date.now()
      };
      
      // Get reason from first result
      let reason = '';
      if (response.results && response.results.length > 0) {
        reason = response.results[0].reason || '';
      }
      
      // Update all badges for this address
      updateAddressBadges(address, response.overall, reason);
    }
  );
}

/**
 * Updates all badges for an address
 * @param address The Solana address
 * @param verdict The verdict
 * @param reason Optional reason for the verdict
 */
function updateAddressBadges(address: string, verdict: Verdict, reason?: string): void {
  // Find all badges for this address
  const badges = document.querySelectorAll(`.${BADGE_CLASS}[data-address="${address}"]`);
  
  // Update each badge
  badges.forEach((badge) => {
    // Remove old verdict class
    Object.values(BADGE_CLASSES).forEach((cls) => {
      badge.classList.remove(cls);
    });
    
    // Add new verdict class
    badge.classList.add(BADGE_CLASSES[verdict]);
    
    // Update text
    badge.textContent = BADGE_TEXT[verdict];
    
    // Update title
    badge.setAttribute('title', reason || `${verdict.charAt(0).toUpperCase() + verdict.slice(1)} token`);
  });
}

/**
 * Processes a DOM node and its children
 * @param node The node to process
 */
function processNode(node: Node): void {
  // Skip if should be ignored
  if (shouldIgnoreNode(node)) {
    return;
  }
  
  // Process text nodes
  if (node.nodeType === Node.TEXT_NODE) {
    processTextNode(node as Text);
    return;
  }
  
  // Process element nodes
  if (node.nodeType === Node.ELEMENT_NODE) {
    // Mark as processed
    processedNodes.add(node);
    
    // Process child nodes
    for (const child of Array.from(node.childNodes)) {
      processNode(child);
    }
  }
}

/**
 * Scans the entire document for Solana addresses
 */
function scanDocument(): void {
  // Process the body
  processNode(document.body);
}

/**
 * Sets up the MutationObserver to watch for DOM changes
 */
function setupMutationObserver(): void {
  // Create observer
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      // Process added nodes
      if (mutation.type === 'childList') {
        for (const node of Array.from(mutation.addedNodes)) {
          processNode(node);
        }
      }
      
      // Process character data changes
      if (mutation.type === 'characterData' && mutation.target.nodeType === Node.TEXT_NODE) {
        processTextNode(mutation.target as Text);
      }
    }
  });
  
  // Start observing
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

/**
 * Sets up message handlers for communication with background script
 */
function setupMessageHandlers(): void {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Handle scan result
    if (message.type === 'scan-result' && message.result) {
      const { address, overall, results } = message.result;
      
      // Update cache
      addressCache[address] = {
        verdict: overall,
        timestamp: Date.now()
      };
      
      // Get reason from first result
      let reason = '';
      if (results && results.length > 0) {
        reason = results[0].reason || '';
      }
      
      // Update badges
      updateAddressBadges(address, overall, reason);
      
      sendResponse({ success: true });
      return true;
    }
    
    // Handle show notification
    if (message.type === 'show-notification') {
      // TODO: Implement notification UI if needed
      console.log('Notification:', message.message);
      sendResponse({ success: true });
      return true;
    }
  });
}

/**
 * Initializes the content script
 */
function initialize(): void {
  console.log('Solana Honeypot Guard content script initialized');
  
  // Inject styles
  injectStyles();
  
  // Set up message handlers
  setupMessageHandlers();
  
  // Initial scan
  scanDocument();
  
  // Set up mutation observer
  setupMutationObserver();
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}
