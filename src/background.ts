/**
 * Background Service Worker for Solana Honeypot Guard
 * Handles context menu integration, message passing, and badge updates
 */
import { scanAddress, ScanSummary } from './providers';
import { extractCandidateAddresses } from './util/sol';

// Badge colors for different verdicts
const BADGE_COLORS: Record<string, string> = {
  'danger': '#FF5252',   // Red
  'warning': '#FFD700',  // Yellow
  'safe': '#14F195',     // Green
  'unknown': '#888888',  // Gray
  'error': '#888888'     // Gray
};

// Badge text for different verdicts
const BADGE_TEXT: Record<string, string> = {
  'danger': '!',
  'warning': '?',
  'safe': '✓',
  'unknown': '?',
  'error': 'x'
};

// In-memory cache for last scan result
let lastScanResult: ScanSummary | null = null;

/**
 * Updates the extension badge based on scan verdict
 * @param verdict The verdict to display
 */
function updateBadge(verdict: string): void {
  const color = BADGE_COLORS[verdict] || BADGE_COLORS['unknown'];
  const text = BADGE_TEXT[verdict] || BADGE_TEXT['unknown'];
  
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
}

/**
 * Scans an address and updates the badge
 * @param address The Solana address to scan
 * @returns Promise resolving to scan summary
 */
async function scanAndUpdateBadge(address: string): Promise<ScanSummary> {
  try {
    // Perform the scan
    const result = await scanAddress(address);
    
    // Update the badge based on the overall verdict
    updateBadge(result.overall);
    
    // Cache the result
    lastScanResult = result;
    
    return result;
  } catch (error) {
    console.error('Error scanning address:', error);
    
    // Update badge to show error
    updateBadge('error');
    
    // Return error result
    return {
      address,
      overall: 'error',
      results: [{
        provider: 'error',
        verdict: 'error',
        reason: `Error: ${error instanceof Error ? error.message : String(error)}`
      }]
    };
  }
}

/**
 * Handles scanning text for Solana addresses
 * @param text The text to scan for addresses
 * @returns Promise resolving to scan result or null if no address found
 */
async function handleTextScan(text: string): Promise<ScanSummary | null> {
  // Extract candidate addresses from the text
  const addresses = extractCandidateAddresses(text);
  
  // If no addresses found, return null
  if (addresses.length === 0) {
    return null;
  }
  
  // Scan the first address found
  return scanAndUpdateBadge(addresses[0]);
}

/**
 * Handles clipboard scan request
 * @returns Promise resolving to scan result or error
 */
async function handleClipboardScan(): Promise<ScanSummary | { error: string }> {
  try {
    // Read from clipboard
    const text = await navigator.clipboard.readText();
    
    // Scan the text for addresses
    const result = await handleTextScan(text);
    
    // If no addresses found, return error
    if (!result) {
      return { error: 'No Solana addresses found in clipboard' };
    }
    
    return result;
  } catch (error) {
    console.error('Error reading clipboard:', error);
    return { error: 'Failed to read clipboard. Make sure you granted permission.' };
  }
}

// Initialize context menu on install/startup
chrome.runtime.onInstalled.addListener(() => {
  // Create context menu item
  chrome.contextMenus.create({
    id: 'scan-selection',
    title: 'Scan selected text for honeypot',
    contexts: ['selection']
  });
  
  // Set initial badge state
  updateBadge('unknown');
});

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'scan-selection' && info.selectionText) {
    // Scan the selected text
    const result = await handleTextScan(info.selectionText);
    
    // If no addresses found, show notification
    if (!result) {
      // Send message to content script if we have a tab
      if (tab?.id) {
        chrome.tabs.sendMessage(tab.id, {
          type: 'show-notification',
          message: 'No Solana addresses found in selected text'
        }).catch(() => {
          // If content script not available, show notification via action popup
          chrome.action.setPopup({ 
            popup: 'popup.html?message=No+Solana+addresses+found+in+selected+text'
          });
        });
      }
      return;
    }
    
    // If we have a tab, send the result to the content script
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, {
        type: 'scan-result',
        result
      }).catch(error => {
        console.log('Content script not available, opening popup instead:', error);
        // If content script not available, open popup with the result
        chrome.action.setPopup({ popup: 'popup.html?address=' + result.address });
        chrome.action.openPopup();
      });
    }
  }
});

// Handle messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Handle scan request
  if (message.type === 'scan') {
    // Scan the address
    scanAndUpdateBadge(message.address)
      .then(result => sendResponse(result))
      .catch(error => {
        console.error('Error in scan handler:', error);
        sendResponse({ error: String(error) });
      });
    
    // Return true to indicate we'll respond asynchronously
    return true;
  }
  
  // Handle clipboard scan request
  if (message.type === 'scan-clipboard') {
    // Scan the clipboard
    handleClipboardScan()
      .then(result => sendResponse(result))
      .catch(error => {
        console.error('Error in clipboard scan handler:', error);
        sendResponse({ error: String(error) });
      });
    
    // Return true to indicate we'll respond asynchronously
    return true;
  }
  
  // Handle get last result request
  if (message.type === 'get-last-result') {
    sendResponse(lastScanResult);
    return true;
  }
  
  // Handle clear badge request
  if (message.type === 'clear-badge') {
    chrome.action.setBadgeText({ text: '' });
    return true;
  }
});

// Listen for tab updates to reset popup
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete') {
    // Reset popup to default
    chrome.action.setPopup({ popup: 'popup.html' });
  }
});

console.log('Solana Honeypot Guard background service worker initialized');
