// Contact Form Functionality with EmailJS Integration

// EmailJS Configuration
const EMAILJS_CONFIG = {
    serviceID: 'service_c62qyef',
    templateID: 'template_rq9d309',
    publicKey: 'w5b2bnHs3rK0I34JU'
};

// Character counter for message textarea
const messageTextarea = document.getElementById('message');
const characterCount = document.querySelector('.character-count');

if (messageTextarea && characterCount) {
    messageTextarea.addEventListener('input', function() {
        const length = this.value.length;
        characterCount.textContent = `${length} / 500`;
        
        if (length > 500) {
            characterCount.style.color = '#ff7b72';
        } else {
            characterCount.style.color = 'var(--text-muted)';
        }
    });
}

// Form submission handler with EmailJS
const contactForm = document.getElementById('contactForm');

if (contactForm) {
    contactForm.addEventListener('submit', function(e) {
        e.preventDefault();
        
        // Get submit button
        const submitBtn = this.querySelector('button[type="submit"]');
        const originalBtnText = submitBtn.innerHTML;
        
        // Disable button and show loading
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> <span>Sending...</span>';
        
        // Get form data
        const formData = {
            from_name: document.getElementById('name').value,
            from_email: document.getElementById('email').value,
            phone: document.getElementById('phone').value || 'Not provided',
            subject: document.getElementById('subject').value,
            company: document.getElementById('company').value || 'Not provided',
            message: document.getElementById('message').value,
            newsletter: document.getElementById('newsletter').checked ? 'Yes' : 'No'
        };
        
        // Validate message length
        if (formData.message.length > 500) {
            showNotification('Message is too long. Please keep it under 500 characters.', 'error');
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnText;
            return;
        }
        
        // Check if EmailJS is configured
        if (EMAILJS_CONFIG.serviceID === 'YOUR_SERVICE_ID') {
            // EmailJS not configured yet - show demo message
            setTimeout(() => {
                showNotification(`Thank you, ${formData.from_name}! Your message has been received (Demo Mode).\n\nTo enable real email sending, please configure EmailJS.`, 'success');
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalBtnText;
                contactForm.reset();
                characterCount.textContent = '0 / 500';
            }, 1000);
            return;
        }
        
        // Send email via EmailJS
        emailjs.send(
            EMAILJS_CONFIG.serviceID,
            EMAILJS_CONFIG.templateID,
            formData,
            EMAILJS_CONFIG.publicKey
        )
        .then(function(response) {
            console.log('SUCCESS!', response.status, response.text);
            showNotification(`Thank you, ${formData.from_name}! Your message has been sent successfully.\n\nI'll get back to you at ${formData.from_email} within 24-48 hours.`, 'success');
            
            // Reset form
            contactForm.reset();
            characterCount.textContent = '0 / 500';
            
        }, function(error) {
            console.error('FAILED...', error);
            showNotification('Sorry, there was an error sending your message. Please try again or email me directly at debsakiya@gmail.com', 'error');
        })
        .finally(function() {
            // Re-enable button
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnText;
        });
    });
}

// Notification function
function showNotification(message, type = 'success') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.innerHTML = `
        <i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-circle'}"></i>
        <span>${message}</span>
        <button class="notification-close"><i class="fas fa-times"></i></button>
    `;
    
    // Add to body
    document.body.appendChild(notification);
    
    // Show notification
    setTimeout(() => notification.classList.add('show'), 100);
    
    // Close button
    notification.querySelector('.notification-close').addEventListener('click', () => {
        notification.classList.remove('show');
        setTimeout(() => notification.remove(), 300);
    });
    
    // Auto close after 5 seconds
    setTimeout(() => {
        notification.classList.remove('show');
        setTimeout(() => notification.remove(), 300);
    }, 5000);
}

// Form reset handler
const resetButton = contactForm?.querySelector('button[type="reset"]');

if (resetButton) {
    resetButton.addEventListener('click', function() {
        setTimeout(() => {
            characterCount.textContent = '0 / 500';
            characterCount.style.color = 'var(--text-muted)';
        }, 10);
    });
}

// Social links hover effects
document.querySelectorAll('.social-link-card').forEach(card => {
    card.addEventListener('mouseenter', function() {
        this.style.transform = 'translateX(10px)';
    });
    
    card.addEventListener('mouseleave', function() {
        this.style.transform = 'translateX(0)';
    });
});

// Contact detail items animation
document.querySelectorAll('.contact-detail-item').forEach((item, index) => {
    item.style.opacity = '0';
    item.style.transform = 'translateY(20px)';
    
    setTimeout(() => {
        item.style.transition = 'all 0.5s ease';
        item.style.opacity = '1';
        item.style.transform = 'translateY(0)';
    }, index * 100);
});

console.log('Contact page loaded successfully!');
