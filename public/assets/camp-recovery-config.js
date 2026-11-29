/* Set the HTTPS service origin for this deployment after verifying its Firebase project. */
window.CAMP_RECOVERY_URL = 'https://aljalacamp-recovery.onrender.com';
window.CAMP_ENABLE_PASSWORD_REVEAL = false;

async function campAccountRequest(action, body, token) {
    const endpoint = new URL('/api/' + action, window.CAMP_RECOVERY_URL);
    const response = await fetch(endpoint, {
        method:'POST',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify(body),
        signal:AbortSignal.timeout(75000)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'service');
    return result;
}
