/**
 * Popup UI script for Solana Honeypot Guard
 * Handles user interaction with the popup and displays scan results
 */
import { extractCandidateAddresses, isProbablySolanaAddress, shortenAddress } from '../util/sol';
import { ScanSummary, Verdict } from '../providers/types';

// DOM element references
const addressInput = document.getElementById('address-input') as HTMLInputElement;
const scanButton = document.getElementById('scan-btn') as HTMLButtonElement;
const clipboardButton = document.getElementById('clipboard-btn') as HTMLButtonElement;
const errorMessage = document.getElementById('error-message') as HTMLDivElement;
const addressDisplay = document.getElementById('address-display') as HTMLDivElement;
const loadingElement = document.getElementById('loading') as HTMLDivElement;
const resultsElement = document.getElementById('results') as HTMLDivElement;
const overallStatus = document.getElementById('overall-status') as HTMLDivElement;
const providerResults = document.getElementById('provider-results') as HTMLDivElement;

// Verdict display configuration
const VERDICT_CLASSES: Record<Verdict, string> = {
  'safe': 'safe',
  'warning': 'warning',
  'danger': 'danger',
  'unknown': '',
  'error': 'danger'
};

const VERDICT_LABELS: Record<Verdict, string> = {
  'safe': 'Safe',
  'warning': 'Warning',
  'danger': 'Honeypot Risk',
  'unknown': 'Unknown',
  'error': 'Error'
};

/**
 * Shows an error message
 * @param message The error message to display
 */
function showError(message: string): void {
  errorMessage.textContent = message;
  errorMessage.classList.add('visible');
}

/**
 * Hides the error message
 */
function hideError(): void {
  errorMessage.textContent = '';
  errorMessage.classList.remove('visible');
}

/**
 * Shows the loading indicator
 */
function showLoading(): void {
  loadingElement.classList.add('visible');
  resultsElement.classList.remove('visible');
}

/**
 * Hides the loading indicator
 */
function hideLoading(): void {
  loadingElement.classList.remove('visible');
}

/**
 * Updates the address display
 * @param address The address to display
 */
function updateAddressDisplay(address: string): void {
  addressDisplay.textContent = address;
  addressDisplay.classList.add('visible');
}

/**
 * Hides the address display
 */
function hideAddressDisplay(): void {
  addressDisplay.classList.remove('visible');
}

/**
 * Validates a Solana address
 * @param address The address to validate
 * @returns True if the address is valid
 */
function validateAddress(address: string): boolean {
  return isProbablySolanaAddress(address);
}

/**
 * Extracts address from text
 * @param text The text to extract from
 * @returns The first valid address found, or null
 */
function extractAddress(text: string): string | null {
  const addresses = extractCandidateAddresses(text);
  return addresses.length > 0 ? addresses[0] : null;
}

/**
 * Renders scan results
 * @param result The scan result to render
 */
function renderResults(result: ScanSummary): void {
  // Update overall status
  overallStatus.textContent = VERDICT_LABELS[result.overall];
  overallStatus.className = 'status-badge';
  if (VERDICT_CLASSES[result.overall]) {
    overallStatus.classList.add(VERDICT_CLASSES[result.overall]);
  }
  
  // Clear previous provider results
  providerResults.innerHTML = '';
  
  // Add provider results
  result.results.forEach(providerResult => {
    const providerItem = document.createElement('div');
    providerItem.className = 'provider-item';
    
    const providerName = document.createElement('div');
    providerName.className = 'provider-name';
    providerName.textContent = providerResult.provider.charAt(0).toUpperCase() + providerResult.provider.slice(1);
    
    const verdict = document.createElement('div');
    verdict.className = `status-badge ${VERDICT_CLASSES[providerResult.verdict] || ''}`;
    verdict.textContent = VERDICT_LABELS[providerResult.verdict];
    
    providerItem.appendChild(providerName);
    providerItem.appendChild(verdict);
    
    // Add reason if available
    if (providerResult.reason) {
      const reason = document.createElement('div');
      reason.className = 'provider-reason';
      reason.textContent = providerResult.reason;
      reason.style.fontSize = '12px';
      reason.style.color = '#888';
      reason.style.marginTop = '4px';
      providerName.appendChild(reason);
    }
    
    providerResults.appendChild(providerItem);
  });
  
  // Show results
  resultsElement.classList.add('visible');
}

/**
 * Scans an address
 * @param address The address to scan
 */
async function scanAddress(address: string): Promise<void> {
  // Validate address
  if (!validateAddress(address)) {
    showError('Invalid Solana address format');
    return;
  }
  
  // Update UI
  hideError();
  showLoading();
  updateAddressDisplay(address);
  
  // Send scan request to background
  chrome.runtime.sendMessage(
    { type: 'scan', address },
    (response) => {
      // Hide loading
      hideLoading();
      
      // Check for error
      if (response && response.error) {
        showError(response.error);
        return;
      }
      
      // Render results
      renderResults(response);
    }
  );
}

/**
 * Handles clipboard button click
 */
async function handleClipboardClick(): Promise<void> {
  try {
    // Request clipboard content
    chrome.runtime.sendMessage(
      { type: 'scan-clipboard' },
      (response) => {
        // Check for error
        if (response && response.error) {
          showError(response.error);
          return;
        }
        
        // Update input with address
        addressInput.value = response.address;
        
        // Render results
        renderResults(response);
      }
    );
  } catch (error) {
    showError(`Failed to read clipboard: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Handles scan button click
 */
function handleScanClick(): void {
  const address = addressInput.value.trim();
  if (!address) {
    showError('Please enter a Solana address');
    return;
  }
  
  scanAddress(address);
}

/**
 * Parses URL query parameters
 * @returns Object with query parameters
 */
function parseQueryParams(): Record<string, string> {
  const params: Record<string, string> = {};
  const queryString = window.location.search.substring(1);
  
  if (!queryString) {
    return params;
  }
  
  const pairs = queryString.split('&');
  for (const pair of pairs) {
    const [key, value] = pair.split('=');
    params[decodeURIComponent(key)] = decodeURIComponent(value || '');
  }
  
  return params;
}

/**
 * Initializes the popup
 */
function initializePopup(): void {
  // Add event listeners
  scanButton.addEventListener('click', handleScanClick);
  clipboardButton.addEventListener('click', handleClipboardClick);
  
  // Handle input changes
  addressInput.addEventListener('input', () => {
    hideError();
    hideAddressDisplay();
  });
  
  // Handle Enter key in input
  addressInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      handleScanClick();
    }
  });
  
  // Check for address in query params
  const params = parseQueryParams();
  if (params.address) {
    addressInput.value = params.address;
    scanAddress(params.address);
  }
  
  // Check for message in query params
  if (params.message) {
    showError(params.message);
  }
  
  // Get last result from background
  chrome.runtime.sendMessage(
    { type: 'get-last-result' },
    (response) => {
      if (response && response.address) {
        addressInput.value = response.address;
        renderResults(response);
        updateAddressDisplay(response.address);
      }
    }
  );
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', initializePopup);
