// ========== БУРГЕР-МЕНЮ ==========
const burger = document.getElementById('burger');
const navList = document.getElementById('navList');

if (burger && navList) {
    burger.addEventListener('click', () => {
        navList.classList.toggle('open');
        burger.classList.toggle('active');
    });

    navList.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
            navList.classList.remove('open');
            burger.classList.remove('active');
        });
    });
}

// ========== ПЛАВНАЯ ПРОКРУТКА ПО ЯКОРЯМ ==========
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        if (target) {
            const headerHeight = document.querySelector('.header').offsetHeight;
            const targetPosition = target.getBoundingClientRect().top + window.scrollY - headerHeight;
            window.scrollTo({
                top: targetPosition,
                behavior: 'smooth'
            });
        }
    });
});

// ========== АНИМАЦИЯ ПОЯВЛЕНИЯ СЕКЦИЙ ПРИ ПРОКРУТКЕ ==========
const sections = document.querySelectorAll('.section');

const observerOptions = {
    threshold: 0.15,
    rootMargin: '0px 0px -40px 0px'
};

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.style.opacity = '1';
            entry.target.style.transform = 'translateY(0)';
        }
    });
}, observerOptions);

sections.forEach(section => {
    section.style.opacity = '0';
    section.style.transform = 'translateY(25px)';
    section.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
    observer.observe(section);
});

// ========== МОДАЛЬНОЕ ОКНО ДЛЯ ГАЛЕРЕИ ==========
const galleryImages = document.querySelectorAll('.gallery__img');

galleryImages.forEach(img => {
    img.addEventListener('click', function () {
        const overlay = document.createElement('div');
        overlay.className = 'gallery-overlay';

        const enlargedImg = document.createElement('img');
        enlargedImg.src = this.src;
        enlargedImg.alt = this.alt;

        overlay.appendChild(enlargedImg);
        document.body.appendChild(overlay);

        overlay.addEventListener('click', () => {
            overlay.remove();
        });
    });
});

// ========== ЭФФЕКТ ПЕЧАТАЮЩЕГОСЯ ТЕКСТА ДЛЯ ЦИТАТЫ ==========
const quoteElement = document.querySelector('.hero__quote');
if (quoteElement) {
    const originalText = quoteElement.textContent;
    quoteElement.textContent = '';
    let i = 0;

    function typeWriter() {
        if (i < originalText.length) {
            quoteElement.textContent += originalText.charAt(i);
            i++;
            setTimeout(typeWriter, 65);
        }
    }

    setTimeout(typeWriter, 900);
}

// ========== ПОДСВЕТКА АКТИВНОГО ПУНКТА МЕНЮ ПРИ ПРОКРУТКЕ ==========
const navLinks = document.querySelectorAll('.nav__link');

window.addEventListener('scroll', () => {
    let current = '';

    document.querySelectorAll('main section[id]').forEach(section => {
        const sectionTop = section.offsetTop - 130;
        if (window.scrollY >= sectionTop) {
            current = section.getAttribute('id');
        }
    });

    navLinks.forEach(link => {
        link.classList.remove('active');
        if (link.getAttribute('href') === `#${current}`) {
            link.classList.add('active');
        }
    });
});

// ========== ВАЛИДАЦИЯ И ОТПРАВКА ФОРМЫ ЧЕРЕЗ FORMSPREE ==========
const contactForm = document.getElementById('contactForm');
const formStatus = document.getElementById('formStatus');
const formSubmitBtn = document.getElementById('formSubmitBtn');
const replytoField = document.getElementById('replytoField');

if (contactForm) {
    // Автоподстановка email в _replyto, чтобы отвечать прямо из почты
    const emailInput = contactForm.querySelector('input[name="email"]');
    if (emailInput && replytoField) {
        emailInput.addEventListener('input', () => {
            replytoField.value = emailInput.value.trim();
        });
    }

    contactForm.addEventListener('submit', async function (e) {
        e.preventDefault();

        const name = contactForm.querySelector('input[name="name"]').value.trim();
        const email = contactForm.querySelector('input[name="email"]').value.trim();
        const phone = contactForm.querySelector('input[name="phone"]').value.trim();
        const message = contactForm.querySelector('textarea[name="message"]').value.trim();
        const agree = contactForm.querySelector('input[name="agree"]').checked;

        // Клиентская валидация
        if (!name || !email || !message || !agree) {
            formStatus.textContent = 'Пожалуйста, заполните все обязательные поля и согласитесь на обработку данных.';
            formStatus.className = 'form-status form-status--error';
            return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            formStatus.textContent = 'Введите корректный email.';
            formStatus.className = 'form-status form-status--error';
            return;
        }

        // Блокируем кнопку
        if (formSubmitBtn) {
            formSubmitBtn.disabled = true;
            formSubmitBtn.textContent = 'Отправка…';
        }
        formStatus.textContent = '';
        formStatus.className = 'form-status';

        try {
            const formData = new FormData(contactForm);

            const response = await fetch(contactForm.action, {
                method: 'POST',
                body: formData,
                headers: { 'Accept': 'application/json' }
            });

            if (response.ok) {
                formStatus.textContent = 'Сообщение успешно отправлено! Мы свяжемся с вами в ближайшее время.';
                formStatus.className = 'form-status form-status--success';
                contactForm.reset();
                if (replytoField) replytoField.value = '';
            } else {
                // Formspree возвращает JSON с ошибками
                let errorMsg = 'Не удалось отправить сообщение. Попробуйте позже.';
                try {
                    const data = await response.json();
                    if (data && Array.isArray(data.errors) && data.errors.length > 0) {
                        errorMsg = data.errors.map(err => err.message).join('; ');
                    }
                } catch (_) { /* игнорируем */ }
                formStatus.textContent = errorMsg;
                formStatus.className = 'form-status form-status--error';
            }
        } catch (error) {
            formStatus.textContent = 'Ошибка сети. Проверьте подключение к интернету и попробуйте снова.';
            formStatus.className = 'form-status form-status--error';
        } finally {
            if (formSubmitBtn) {
                formSubmitBtn.disabled = false;
                formSubmitBtn.textContent = 'Отправить';
            }
        }
    });
}