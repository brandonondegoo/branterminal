/**
 * Options page script for Solana Honeypot Guard
 * Handles saving and loading provider configurations
 */

// DOM element references
const birdeyeEnabledCheckbox = document.getElementById('birdeye-enabled') as HTMLInputElement;
const birdeyeApiKeyInput = document.getElementById('birdeye-api-key') as HTMLInputElement;
const heliusEnabledCheckbox = document.getElementById('helius-enabled') as HTMLInputElement;
const heliusApiKeyInput = document.getElementById('helius-api-key') as HTMLInputElement;
const solscanEnabledCheckbox = document.getElementById('solscan-enabled') as HTMLInputElement;
const solscanApiKeyInput = document.getElementById('solscan-api-key') as HTMLInputElement;
const saveButton = document.getElementById('save-button') as HTMLButtonElement;
const statusMessage = document.getElementById('status-message') as HTMLDivElement;

// Storage keys
const STORAGE_KEYS = {
  BIRDEYE_ENABLED: 'birdeye-enabled',
  BIRDEYE_API_KEY: 'birdeye-api-key',
  HELIUS_ENABLED: 'helius-enabled',
  HELIUS_API_KEY: 'helius-api-key',
  SOLSCAN_ENABLED: 'solscan-enabled',
  SOLSCAN_API_KEY: 'solscan-api-key'
};

/**
 * Shows a status message
 * @param message The message to display
 * @param isError Whether the message is an error
 */
function showStatusMessage(message: string, isError: boolean = false): void {
  statusMessage.textContent = message;
  statusMessage.className = 'status-message';
  
  if (isError) {
    statusMessage.classList.add('error');
  } else {
    statusMessage.classList.add('success');
  }
  
  // Auto-hide the message after 3 seconds
  setTimeout(() => {
    statusMessage.className = 'status-message';
  }, 3000);
}

/**
 * Loads saved settings from storage
 */
async function loadSettings(): Promise<void> {
  chrome.storage.local.get(Object.values(STORAGE_KEYS), (result) => {
    // Birdeye settings
    birdeyeEnabledCheckbox.checked = result[STORAGE_KEYS.BIRDEYE_ENABLED] === true;
    birdeyeApiKeyInput.value = result[STORAGE_KEYS.BIRDEYE_API_KEY] || '';
    
    // Helius settings
    heliusEnabledCheckbox.checked = result[STORAGE_KEYS.HELIUS_ENABLED] === true;
    heliusApiKeyInput.value = result[STORAGE_KEYS.HELIUS_API_KEY] || '';
    
    // Solscan settings
    solscanEnabledCheckbox.checked = result[STORAGE_KEYS.SOLSCAN_ENABLED] === true;
    solscanApiKeyInput.value = result[STORAGE_KEYS.SOLSCAN_API_KEY] || '';
    
    // Update UI state based on loaded settings
    updateUIState();
  });
}

/**
 * Updates UI state based on current settings
 * (e.g., disable API key inputs when provider is disabled)
 */
function updateUIState(): void {
  // Birdeye
  birdeyeApiKeyInput.disabled = !birdeyeEnabledCheckbox.checked;
  
  // Helius
  heliusApiKeyInput.disabled = !heliusEnabledCheckbox.checked;
  
  // Solscan
  solscanApiKeyInput.disabled = !solscanEnabledCheckbox.checked;
}

/**
 * Saves settings to storage
 */
async function saveSettings(): Promise<void> {
  // Prepare settings object
  const settings: Record<string, any> = {
    [STORAGE_KEYS.BIRDEYE_ENABLED]: birdeyeEnabledCheckbox.checked,
    [STORAGE_KEYS.BIRDEYE_API_KEY]: birdeyeApiKeyInput.value.trim(),
    [STORAGE_KEYS.HELIUS_ENABLED]: heliusEnabledCheckbox.checked,
    [STORAGE_KEYS.HELIUS_API_KEY]: heliusApiKeyInput.value.trim(),
    [STORAGE_KEYS.SOLSCAN_ENABLED]: solscanEnabledCheckbox.checked,
    [STORAGE_KEYS.SOLSCAN_API_KEY]: solscanApiKeyInput.value.trim()
  };
  
  // Validate settings
  if (birdeyeEnabledCheckbox.checked && !birdeyeApiKeyInput.value.trim()) {
    showStatusMessage('Birdeye API key is required when enabled', true);
    return;
  }
  
  if (heliusEnabledCheckbox.checked && !heliusApiKeyInput.value.trim()) {
    showStatusMessage('Helius API key is required when enabled', true);
    return;
  }
  
  if (solscanEnabledCheckbox.checked && !solscanApiKeyInput.value.trim()) {
    showStatusMessage('Solscan API key is required when enabled', true);
    return;
  }
  
  // Save to storage
  chrome.storage.local.set(settings, () => {
    if (chrome.runtime.lastError) {
      showStatusMessage(`Error saving settings: ${chrome.runtime.lastError.message}`, true);
    } else {
      showStatusMessage('Settings saved successfully!');
      
      // Notify background script that settings have changed
      chrome.runtime.sendMessage({ type: 'settings-updated' });
    }
  });
}

/**
 * Initializes the options page
 */
function initializeOptionsPage(): void {
  // Load saved settings
  loadSettings();
  
  // Add event listeners
  saveButton.addEventListener('click', saveSettings);
  
  // Add event listeners for checkboxes to update UI state
  birdeyeEnabledCheckbox.addEventListener('change', updateUIState);
  heliusEnabledCheckbox.addEventListener('change', updateUIState);
  solscanEnabledCheckbox.addEventListener('change', updateUIState);
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', initializeOptionsPage);
