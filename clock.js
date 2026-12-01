// Clock Widget JavaScript

function updateClock() {
    const now = new Date();
    
    // Update digital time
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const seconds = now.getSeconds();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 || 12;
    
    const digitalTime = document.getElementById('digitalTime');
    if (digitalTime) {
        digitalTime.textContent = `${displayHours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ${ampm}`;
    }
    
    // Update greeting with day and date
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    
    const dayName = days[now.getDay()];
    const monthName = months[now.getMonth()];
    const date = now.getDate();
    const year = now.getFullYear();
    
    const clockGreeting = document.getElementById('clockGreeting');
    if (clockGreeting) {
        clockGreeting.textContent = `Today is ${dayName}, ${monthName} ${date}, ${year}. 😊`;
    }
    
    // Update analog clock hands
    const secondHand = document.getElementById('secondHand');
    const minuteHand = document.getElementById('minuteHand');
    const hourHand = document.getElementById('hourHand');
    
    if (secondHand && minuteHand && hourHand) {
        const secondDegrees = ((seconds / 60) * 360) + 90;
        const minuteDegrees = ((minutes / 60) * 360) + ((seconds / 60) * 6) + 90;
        const hourDegrees = ((hours % 12 / 12) * 360) + ((minutes / 60) * 30) + 90;
        
        secondHand.style.transform = `rotate(${secondDegrees}deg)`;
        minuteHand.style.transform = `rotate(${minuteDegrees}deg)`;
        hourHand.style.transform = `rotate(${hourDegrees}deg)`;
    }
}

// Initialize clock
if (document.getElementById('digitalTime')) {
    updateClock();
    setInterval(updateClock, 1000);
}
