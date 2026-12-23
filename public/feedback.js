async function submitFeedback(event) {
    event.preventDefault();
    const form = document.getElementById('feedbackForm');
    const area = document.getElementById('area').value;
    const rating = document.getElementById('rating').value;
    const message = document.getElementById('message').value.trim();
    const fullName = document.getElementById('fullName').value.trim();
    const email = document.getElementById('email').value.trim();
    if (!message) return showNotification('Please describe your experience.', 'error');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
        const response = await fetch('/api/feedback', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({fullName, email, rating: rating || null, message: '[' + area + '] ' + message})
        });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.message || 'Could not submit feedback.');
        showNotification('Thank you. Your feedback has been submitted for review.', 'success');
        form.reset();
    } catch (error) {
        showNotification(error.message || 'Submission failed. Please try again later.', 'error');
    } finally {
        button.disabled = false;
    }
}
function showNotification(message, type = 'info') {
    const notif = document.getElementById('feedbackNotification');
    notif.textContent = message;
    notif.className = 'notification ' + type;
    notif.classList.remove('hidden');
    setTimeout(() => notif.classList.add('hidden'), 5000);
}