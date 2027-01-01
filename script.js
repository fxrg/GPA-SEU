// متغيرات عامة
let courses = [];
let courseId = 1;
let currentLanguage = 'ar';
let currentTheme = 'light';
let editingCourseId = null;
let activeCalculatorTab = 'semester';
let lastAddedCourseId = null;

// Grade scale lookup tables (PMAU 4.00 official system — strictly preserved)
const GRADE_OPTIONS_BY_HOURS = {
    '3': [
        { letter: 'A+', value: '12', text: 'A+ (12)' },
        { letter: 'A', value: '11.3', text: 'A (11.3)' },
        { letter: 'B+', value: '10.5', text: 'B+ (10.5)' },
        { letter: 'B', value: '9', text: 'B (9)' },
        { letter: 'C+', value: '7.5', text: 'C+ (7.5)' },
        { letter: 'C', value: '6', text: 'C (6)' },
        { letter: 'D+', value: '4.5', text: 'D+ (4.5)' },
        { letter: 'D', value: '3', text: 'D (3)' },
        { letter: 'F', value: '0', text: 'F (0)' },
        { letter: 'NP', value: 'NP', text: 'NP (ناجح)' },
        { letter: 'NF', value: 'NF', text: 'NF (راسب)' }
    ],
    '2': [
        { letter: 'A+', value: '8', text: 'A+ (8)' },
        { letter: 'A', value: '7.5', text: 'A (7.5)' },
        { letter: 'B+', value: '7', text: 'B+ (7)' },
        { letter: 'B', value: '6', text: 'B (6)' },
        { letter: 'C+', value: '5', text: 'C+ (5)' },
        { letter: 'C', value: '4', text: 'C (4)' },
        { letter: 'D+', value: '3', text: 'D+ (3)' },
        { letter: 'D', value: '2', text: 'D (2)' },
        { letter: 'F', value: '0', text: 'F (0)' },
        { letter: 'NP', value: 'NP', text: 'NP (ناجح)' },
        { letter: 'NF', value: 'NF', text: 'NF (راسب)' }
    ]
};

const DEFAULT_COURSE_NAMES = new Set([
    '',
    'مادة بدون اسم',
    'بدون اسم',
    'Unnamed Course',
    'Untitled Course'
]);

const TAB_INDEX_MAP = {
    semester: 0,
    cumulative: 1,
    target: 2
};

// Active requestAnimationFrame handles for numeric tweening
const activeNumberAnimations = new WeakMap();

function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Smoothly interpolate numeric readouts over 250ms (60fps rAF, tabular-nums)
 */
function animateNumber(el, targetValue, options = {}) {
    if (!el) return;
    const {
        decimals = 2,
        duration = 250,
        showSign = false,
        animate = true
    } = options;

    const format = (val) => {
        const safe = Math.abs(val) < 1e-9 ? 0 : val;
        const formatted = safe.toFixed(decimals);
        if (showSign) {
            return (safe > 0 ? '+' : '') + formatted;
        }
        return formatted;
    };

    const existingRaf = activeNumberAnimations.get(el);
    if (existingRaf) {
        cancelAnimationFrame(existingRaf);
        activeNumberAnimations.delete(el);
    }

    const prevAttr = el.getAttribute('data-numeric-value');
    const startValue = prevAttr !== null ? parseFloat(prevAttr) : parseFloat(el.textContent);

    if (!animate || prefersReducedMotion() || isNaN(startValue) || Math.abs(startValue - targetValue) < 1e-6) {
        el.textContent = format(targetValue);
        el.setAttribute('data-numeric-value', String(targetValue));
        return;
    }

    const startTime = performance.now();
    const diff = targetValue - startValue;

    const tick = (now) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        // Ease-out cubic for crisp fintech deceleration
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = startValue + diff * eased;

        el.textContent = format(current);

        if (progress < 1) {
            const rafId = requestAnimationFrame(tick);
            activeNumberAnimations.set(el, rafId);
        } else {
            el.textContent = format(targetValue);
            el.setAttribute('data-numeric-value', String(targetValue));
            activeNumberAnimations.delete(el);
        }
    };

    const rafId = requestAnimationFrame(tick);
    activeNumberAnimations.set(el, rafId);
}

/**
 * Unified Segmented Control — GPU-composited translateX() sliding pill
 */
function switchCalculatorTab(tabName) {
    if (!(tabName in TAB_INDEX_MAP)) return;
    activeCalculatorTab = tabName;

    const tabs = document.querySelectorAll('#modeSegmentedControl .segmented-tab');
    tabs.forEach(tab => {
        const isSelected = tab.getAttribute('data-tab') === tabName;
        tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    });

    const panelMap = {
        semester: 'calculator',
        cumulative: 'cumulative-section',
        target: 'target-gpa-section'
    };

    Object.entries(panelMap).forEach(([key, panelId]) => {
        const panel = document.getElementById(panelId);
        if (panel) {
            panel.classList.toggle('is-active', key === tabName);
        }
    });

    updateSegmentedPill();
}

function updateSegmentedPill() {
    const pill = document.getElementById('segmentedPill');
    if (!pill) return;
    const index = TAB_INDEX_MAP[activeCalculatorTab] ?? 0;
    const isRtl = document.documentElement.getAttribute('dir') === 'rtl';
    const offset = isRtl ? -(index * 100) : (index * 100);
    pill.style.transform = `translateX(${offset}%)`;
}

function isDefaultCourseName(course) {
    if (!course) return true;
    if (course.isDefaultName) return true;
    const raw = typeof course.name === 'string' ? course.name.trim() : '';
    return DEFAULT_COURSE_NAMES.has(raw);
}

function getCourseDisplayName(course) {
    if (isDefaultCourseName(course)) {
        return getTranslation('مادة بدون اسم', 'Untitled Course');
    }
    return course.name;
}

function getLetterForCourseGrade(grade, hours) {
    if (grade === 'NP' || grade === 'NF') return grade;
    const list = GRADE_OPTIONS_BY_HOURS[String(hours)] || GRADE_OPTIONS_BY_HOURS['3'];
    const match = list.find(g => g.value === String(grade));
    if (match) return match.letter;
    // Fallback across both tables
    for (const key of ['3', '2']) {
        const fallback = GRADE_OPTIONS_BY_HOURS[key].find(g => g.value === String(grade));
        if (fallback) return fallback.letter;
    }
    return String(grade);
}

function getGradeTierClass(letter) {
    if (letter === 'A+' || letter === 'A') return 'grade-tier-top';
    if (letter === 'B+' || letter === 'B') return 'grade-tier-high';
    if (letter === 'F') return 'grade-tier-low';
    if (letter === 'NP' || letter === 'NF') return 'grade-tier-pf';
    return 'grade-tier-mid';
}

// Form submission handler (supports Enter key seamlessly)
function handleCourseFormSubmit(event) {
    if (event) event.preventDefault();
    if (editingCourseId !== null) {
        saveEditedCourse();
    } else {
        addCourse();
    }
}

// Edit course: load into form and switch add button to save mode
function startEditCourse(id) {
    const course = courses.find(c => c.id === id);
    if (!course) return;
    editingCourseId = id;

    // Ensure semester tab is active
    if (activeCalculatorTab !== 'semester') {
        switchCalculatorTab('semester');
    }

    const nameInput = document.getElementById('courseName');
    const hoursSelect = document.getElementById('courseHours');
    const gradeSelect = document.getElementById('courseGrade');

    if (nameInput) nameInput.value = isDefaultCourseName(course) ? '' : (course.name || '');
    if (hoursSelect) hoursSelect.value = String(course.hours);
    if (typeof updateGradeOptions === 'function') { updateGradeOptions(); }
    if (gradeSelect) gradeSelect.value = String(course.grade);

    setSubmitButtonMode('edit');
    highlightEditingRow();

    if (nameInput) {
        nameInput.focus();
        nameInput.select();
    }
}

function cancelEditCourse() {
    editingCourseId = null;
    clearInputs();
    setSubmitButtonMode('add');
    highlightEditingRow();
    const nameInput = document.getElementById('courseName');
    if (nameInput) nameInput.focus();
}

function setSubmitButtonMode(mode) {
    const btn = document.querySelector('.add-btn');
    const cancelBtn = document.getElementById('cancelEditBtn');
    if (cancelBtn) {
        cancelBtn.classList.toggle('hidden', mode !== 'edit');
    }
    if (!btn) return;
    const icon = btn.querySelector('svg');
    const labelSpan = btn.querySelector('span');

    if (mode === 'edit') {
        if (icon) icon.innerHTML = '<polyline points="20 6 9 17 4 12"/>';
        const ar = 'حفظ';
        const en = 'Save';
        if (labelSpan) {
            labelSpan.setAttribute('data-ar', ar);
            labelSpan.setAttribute('data-en', en);
            labelSpan.textContent = getTranslation(ar, en);
        } else {
            btn.textContent = getTranslation(ar, en);
        }
    } else {
        if (icon) icon.innerHTML = '<path d="M5 12h14M12 5v14"/>';
        const arAdd = 'إضافة';
        const enAdd = 'Add';
        if (labelSpan) {
            labelSpan.setAttribute('data-ar', arAdd);
            labelSpan.setAttribute('data-en', enAdd);
            labelSpan.textContent = getTranslation(arAdd, enAdd);
        } else {
            btn.textContent = getTranslation(arAdd, enAdd);
        }
    }
}

function highlightEditingRow() {
    const rows = document.querySelectorAll('#coursesList .course-item');
    rows.forEach(row => {
        const rowId = parseInt(row.getAttribute('data-course-id'), 10);
        row.classList.toggle('is-editing', editingCourseId !== null && rowId === editingCourseId);
    });
}

// Save edited values back to array and recalc
function saveEditedCourse() {
    if (editingCourseId == null) return;

    const nameInput = document.getElementById('courseName');
    const hoursSelect = document.getElementById('courseHours');
    const gradeSelect = document.getElementById('courseGrade');

    const rawName = nameInput && typeof nameInput.value === 'string' ? nameInput.value.trim() : '';
    const courseHours = parseInt(hoursSelect && hoursSelect.value ? hoursSelect.value : '0', 10);
    const courseGrade = gradeSelect && gradeSelect.value ? gradeSelect.value : '0';

    const idx = courses.findIndex(c => c.id === editingCourseId);
    if (idx === -1) return;

    courses[idx].name = rawName;
    courses[idx].isDefaultName = !rawName;
    courses[idx].hours = courseHours;
    courses[idx].grade = courseGrade;
    courses[idx].points = calculatePoints(courseGrade, courseHours);

    editingCourseId = null;
    updateCoursesList();
    updateResults(true);
    saveToLocalStorage();

    clearInputs();
    setSubmitButtonMode('add');

    if (nameInput) nameInput.focus();
    showNotification(getTranslation('تم تحديث المقرر بنجاح', 'Course updated successfully'), 'success');
}

// Inline credit hours editing on a course row (preserves letter grade seamlessly)
function updateCourseHoursInline(id, newHoursValue) {
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return;

    const course = courses[idx];
    const newHours = parseInt(newHoursValue, 10);
    if (isNaN(newHours) || course.hours === newHours) return;

    const currentLetter = getLetterForCourseGrade(course.grade, course.hours);
    const newOptions = GRADE_OPTIONS_BY_HOURS[String(newHours)] || GRADE_OPTIONS_BY_HOURS['3'];
    const mapped = newOptions.find(opt => opt.letter === currentLetter);

    course.hours = newHours;
    course.grade = mapped ? mapped.value : newOptions[0].value;
    course.points = calculatePoints(course.grade, course.hours);

    updateCoursesList();
    updateResults(true);
    saveToLocalStorage();
}

// Inline grade editing on a course row (instant live GPA update)
function updateCourseGradeInline(id, newGradeValue) {
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return;

    const course = courses[idx];
    course.grade = String(newGradeValue);
    course.points = calculatePoints(course.grade, course.hours);

    // Update row points & badge styling in-place without losing focus
    const row = document.querySelector(`.course-item[data-course-id="${id}"]`);
    if (row) {
        const isPassFail = course.grade === 'NP' || course.grade === 'NF';
        const letter = getLetterForCourseGrade(course.grade, course.hours);
        const gradeSelect = row.querySelector('.row-grade-badge');
        if (gradeSelect) {
            gradeSelect.className = `row-select-badge row-grade-badge ${getGradeTierClass(letter)}`;
        }
        const pointsEl = row.querySelector('.row-points');
        if (pointsEl) {
            pointsEl.innerHTML = isPassFail
                ? `<span style="color: var(--text-muted);">--</span>`
                : `<bdi dir="ltr">${course.points.toFixed(1)}</bdi>`;
        }
        const subMetaEl = row.querySelector('.course-submeta');
        if (subMetaEl) {
            subMetaEl.textContent = isPassFail
                ? getTranslation('لا تدخل في المعدل', 'Excluded from GPA')
                : '';
            subMetaEl.classList.toggle('hidden', !isPassFail);
        }
    } else {
        updateCoursesList();
    }

    updateResults(true);
    saveToLocalStorage();
}

// تهيئة التطبيق
document.addEventListener('DOMContentLoaded', function() {
    loadFromLocalStorage();
    loadTheme();
    loadLanguage();
    updateGradeOptions();
    updateSegmentedPill();
    updateCoursesList();
    updateResults(false);

    // Keyboard accessibility: Enter on select controls in course entry bar submits immediately
    const courseFormControls = ['courseHours', 'courseGrade'];
    courseFormControls.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCourseFormSubmit();
                } else if (e.key === 'Escape' && editingCourseId !== null) {
                    cancelEditCourse();
                }
            });
        }
    });

    const courseNameInput = document.getElementById('courseName');
    if (courseNameInput) {
        courseNameInput.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && editingCourseId !== null) {
                cancelEditCourse();
            }
        });
    }

    // Keyboard Arrow navigation for Segmented Control (RTL-aware)
    const segControl = document.getElementById('modeSegmentedControl');
    if (segControl) {
        const orderedTabs = ['semester', 'cumulative', 'target'];
        segControl.addEventListener('keydown', function(e) {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const isRtl = document.documentElement.getAttribute('dir') === 'rtl';
            const delta = (e.key === 'ArrowRight' ? 1 : -1) * (isRtl ? -1 : 1);
            const currentIdx = orderedTabs.indexOf(activeCalculatorTab);
            const nextIdx = (currentIdx + delta + orderedTabs.length) % orderedTabs.length;
            const nextTab = orderedTabs[nextIdx];
            switchCalculatorTab(nextTab);
            const btn = document.getElementById(`tab-${nextTab}`);
            if (btn) btn.focus();
        });
    }

    // Enter triggers calculation in Cumulative & Target forms
    ['currentGPA', 'currentHours'].forEach(id => {
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    autoCalculateGPA();
                }
            });
        }
    });

    ['targetCurrentGPA', 'targetCurrentHours', 'targetDesiredGPA'].forEach(id => {
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    calculateTargetGPA();
                }
            });
        }
    });

    // إضافة مستمع لحقل المعدل التراكمي
    const currentGPAInput = document.getElementById('currentGPA');
    if (currentGPAInput) {
        currentGPAInput.addEventListener('blur', function(e) {
            const value = parseFloat(e.target.value);
            if (!isNaN(value) && value >= 0 && value <= 4) {
                e.target.value = value.toFixed(2);
            } else if (e.target.value.trim() !== '') {
                e.target.value = '';
                showNotification(getTranslation('يرجى إدخال قيمة صحيحة للمعدل التراكمي (0-4)', 'Please enter a valid GPA value (0-4)'), 'warning');
            }
        });
    }

    // إضافة مستمع لحقل الساعات المكتسبة
    const currentHoursInput = document.getElementById('currentHours');
    if (currentHoursInput) {
        currentHoursInput.addEventListener('input', function(e) {
            e.target.value = e.target.value.replace(/[^0-9]/g, '');
        });

        currentHoursInput.addEventListener('blur', function(e) {
            const value = parseInt(e.target.value, 10);
            if (!isNaN(value) && value >= 0) {
                e.target.value = value.toString();
            } else if (e.target.value.trim() !== '') {
                e.target.value = '';
                showNotification(getTranslation('يرجى إدخال رقم صحيح للساعات المكتسبة', 'Please enter a valid number for earned hours'), 'warning');
            }
        });

        currentHoursInput.addEventListener('paste', function(e) {
            e.preventDefault();
            const paste = (e.clipboardData || window.clipboardData).getData('text');
            const numericValue = paste.replace(/[^0-9]/g, '');
            if (numericValue) {
                e.target.value = numericValue;
            }
        });
    }
});

// دوال الوضع المظلم
function toggleTheme() {
    currentTheme = currentTheme === 'light' ? 'dark' : 'light';
    applyTheme(currentTheme);
    localStorage.setItem('theme', currentTheme);

    showNotification(
        getTranslation('تم تغيير المظهر', 'Theme updated'),
        'success'
    );
}

function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }

    const metaTheme = document.getElementById('metaThemeColor');
    if (metaTheme) {
        metaTheme.setAttribute('content', theme === 'dark' ? '#09090B' : '#FAFAFA');
    }

    updateThemeIcon();
}

function updateThemeIcon() {
    const moonIcon = document.querySelector('.theme-icon-moon');
    const sunIcon = document.querySelector('.theme-icon-sun');
    if (moonIcon && sunIcon) {
        moonIcon.classList.toggle('hidden', currentTheme === 'dark');
        sunIcon.classList.toggle('hidden', currentTheme !== 'dark');
    }
}

function loadTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    currentTheme = savedTheme;
    applyTheme(currentTheme);
}

// دوال تغيير اللغة
function toggleLanguage() {
    currentLanguage = currentLanguage === 'ar' ? 'en' : 'ar';
    document.documentElement.setAttribute('lang', currentLanguage);
    document.documentElement.setAttribute('dir', currentLanguage === 'ar' ? 'rtl' : 'ltr');
    localStorage.setItem('language', currentLanguage);

    updateLanguageContent();
    updateSegmentedPill();
    updateCoursesList();
    updateResults(false);

    // Refresh dynamic grade options while keeping current selection
    const gradeSelect = document.getElementById('courseGrade');
    const prevGrade = gradeSelect ? gradeSelect.value : null;
    if (typeof updateGradeOptions === 'function') {
        updateGradeOptions();
        if (gradeSelect && prevGrade) gradeSelect.value = prevGrade;
    }

    showNotification(
        getTranslation('تم تغيير اللغة', 'Language updated'),
        'success'
    );
}

function loadLanguage() {
    const savedLanguage = localStorage.getItem('language') || 'ar';
    currentLanguage = savedLanguage;
    document.documentElement.setAttribute('lang', currentLanguage);
    document.documentElement.setAttribute('dir', currentLanguage === 'ar' ? 'rtl' : 'ltr');

    updateLanguageContent();
}

function updateLanguageContent() {
    const elements = document.querySelectorAll('[data-ar], [data-en]');
    elements.forEach(element => {
        const text = element.getAttribute(`data-${currentLanguage}`);
        if (text) {
            element.textContent = text;
        }
    });

    const inputs = document.querySelectorAll('[data-ar-placeholder], [data-en-placeholder]');
    inputs.forEach(input => {
        const placeholder = input.getAttribute(`data-${currentLanguage}-placeholder`);
        if (placeholder) {
            input.placeholder = placeholder;
        }
    });

    const gradeOptions = document.querySelectorAll('#courseGrade option[data-ar], #courseGrade option[data-en]');
    gradeOptions.forEach(option => {
        const text = option.getAttribute(`data-${currentLanguage}`);
        if (text) {
            option.textContent = text;
        }
    });

    const buttons = document.querySelectorAll('.theme-toggle, .language-toggle');
    buttons.forEach(button => {
        if (button.classList.contains('theme-toggle')) {
            button.title = getTranslation('تبديل المظهر', 'Toggle dark mode');
        } else if (button.classList.contains('language-toggle')) {
            button.title = getTranslation('تغيير اللغة', 'Change language');
        }
    });
}

function getTranslation(arabic, english) {
    return currentLanguage === 'ar' ? arabic : english;
}

// إضافة مادة جديدة
function addCourse() {
    const nameInput = document.getElementById('courseName');
    const rawName = nameInput ? nameInput.value.trim() : '';
    const courseHours = parseInt(document.getElementById('courseHours').value, 10);
    const courseGrade = document.getElementById('courseGrade').value;

    const course = {
        id: courseId++,
        name: rawName,
        isDefaultName: !rawName,
        hours: courseHours,
        grade: courseGrade,
        points: calculatePoints(courseGrade, courseHours)
    };

    courses.push(course);
    lastAddedCourseId = course.id;

    updateCoursesList();
    updateResults(true);
    saveToLocalStorage();

    // Clear course name while keeping focus ready for rapid keyboard entry
    clearInputs(true);

    showNotification(getTranslation('تم إضافة المادة بنجاح', 'Course added successfully'), 'success');
}

// حساب النقاط حسب الدرجة وعدد الساعات
function calculatePoints(grade, hours) {
    if (grade === 'NP' || grade === 'NF') {
        return 0;
    }
    return parseFloat(grade);
}

// حذف مادة مع انتقال سلس (Fade + GPU FLIP settle)
function deleteCourse(id) {
    if (editingCourseId === id) {
        editingCourseId = null;
        setSubmitButtonMode('add');
        clearInputs();
    }

    const performRemove = () => {
        // Snapshot positions of remaining rows (First)
        const remainingBefore = new Map();
        if (!prefersReducedMotion()) {
            document.querySelectorAll('#coursesList .course-item').forEach(el => {
                const rowId = parseInt(el.getAttribute('data-course-id'), 10);
                if (rowId !== id) {
                    remainingBefore.set(rowId, el.getBoundingClientRect().top);
                }
            });
        }

        courses = courses.filter(course => course.id !== id);
        updateCoursesList();
        updateResults(true);
        saveToLocalStorage();

        // FLIP animate remaining siblings smoothly via GPU transform
        if (remainingBefore.size > 0) {
            const rowsAfter = document.querySelectorAll('#coursesList .course-item');
            rowsAfter.forEach(el => {
                const rowId = parseInt(el.getAttribute('data-course-id'), 10);
                const prevTop = remainingBefore.get(rowId);
                if (prevTop !== undefined) {
                    const nextTop = el.getBoundingClientRect().top;
                    const deltaY = prevTop - nextTop;
                    if (Math.abs(deltaY) > 0.5) {
                        el.style.transition = 'none';
                        el.style.transform = `translateY(${deltaY}px)`;
                        void el.offsetHeight;
                        el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
                        el.style.transform = 'translateY(0)';
                        el.addEventListener('transitionend', function cleanup() {
                            el.style.transition = '';
                            el.style.transform = '';
                            el.removeEventListener('transitionend', cleanup);
                        }, { once: true });
                    }
                }
            });
        }

        showNotification(getTranslation('تم حذف المادة بنجاح', 'Course deleted successfully'), 'success');
    };

    const rowEl = document.querySelector(`#coursesList .course-item[data-course-id="${id}"]`);
    if (rowEl && !prefersReducedMotion()) {
        rowEl.classList.add('row-exit');
        setTimeout(performRemove, 150);
    } else {
        performRemove();
    }
}

// تحديث قائمة المواد
function updateCoursesList() {
    const coursesList = document.getElementById('coursesList');
    const ledgerHeader = document.getElementById('courseLedgerHeader');
    const countBadge = document.getElementById('courseCountBadge');

    if (countBadge) {
        countBadge.textContent = String(courses.length);
    }

    if (courses.length === 0) {
        if (ledgerHeader) ledgerHeader.classList.add('hidden');
        coursesList.innerHTML = `
            <div class="empty-state">
                <p class="text-sm font-medium" style="color: var(--text-secondary);">${getTranslation('لا توجد مواد مضافة بعد', 'No courses added yet')}</p>
                <p class="text-xs mt-1" style="color: var(--text-muted);">${getTranslation('أضف مادة أعلاه واضغط Enter لإدخال سريع', 'Add a course above and press Enter for rapid entry')}</p>
            </div>
        `;
        lastAddedCourseId = null;
        return;
    }

    if (ledgerHeader) ledgerHeader.classList.remove('hidden');

    const hrsUnit = getTranslation('س', 'hrs');
    const editLabel = getTranslation('تعديل الاسم', 'Edit name');
    const deleteLabel = getTranslation('حذف', 'Delete');

    coursesList.innerHTML = courses.map(course => {
        const isPassFail = course.grade === 'NP' || course.grade === 'NF';
        const displayName = getCourseDisplayName(course);
        const letter = getLetterForCourseGrade(course.grade, course.hours);
        const tierClass = getGradeTierClass(letter);
        const isNew = lastAddedCourseId === course.id;
        const isEditing = editingCourseId === course.id;

        const gradeOptionsList = GRADE_OPTIONS_BY_HOURS[String(course.hours)] || GRADE_OPTIONS_BY_HOURS['3'];
        const gradeOptionsHtml = gradeOptionsList.map(opt => {
            const label = opt.letter === 'NP'
                ? getTranslation('NP', 'NP')
                : opt.letter === 'NF'
                    ? getTranslation('NF', 'NF')
                    : opt.letter;
            const selected = String(course.grade) === opt.value ? 'selected' : '';
            return `<option value="${opt.value}" ${selected}>${label}</option>`;
        }).join('');

        return `
        <div class="course-item ${isNew ? 'row-enter' : ''} ${isEditing ? 'is-editing' : ''}" data-course-id="${course.id}">
            <div class="course-name-wrap">
                <div class="course-name" title="${escapeHtml(displayName)}"><bdi>${escapeHtml(displayName)}</bdi></div>
                <div class="course-submeta ${isPassFail ? '' : 'hidden'}">${isPassFail ? getTranslation('لا تدخل في المعدل', 'Excluded from GPA') : ''}</div>
            </div>
            <div class="row-credit-cell">
                <select class="row-select-badge" aria-label="${getTranslation('عدد الساعات', 'Credit hours')}" onchange="updateCourseHoursInline(${course.id}, this.value)">
                    <option value="3" ${course.hours === 3 ? 'selected' : ''}>3 ${hrsUnit}</option>
                    <option value="2" ${course.hours === 2 ? 'selected' : ''}>2 ${hrsUnit}</option>
                </select>
            </div>
            <div class="row-grade-cell">
                <select class="row-select-badge row-grade-badge ${tierClass}" dir="ltr" aria-label="${getTranslation('التقدير', 'Grade')}" onchange="updateCourseGradeInline(${course.id}, this.value)">
                    ${gradeOptionsHtml}
                </select>
            </div>
            <div class="row-points tabular">
                ${isPassFail ? '<span style="color: var(--text-muted);">--</span>' : `<bdi dir="ltr">${course.points.toFixed(1)}</bdi>`}
            </div>
            <div class="course-actions">
                <button type="button" class="row-icon-btn edit-btn" onclick="startEditCourse(${course.id})" title="${editLabel}" aria-label="${editLabel}">
                    <svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                </button>
                <button type="button" class="row-icon-btn delete-btn" onclick="deleteCourse(${course.id})" title="${deleteLabel}" aria-label="${deleteLabel}">
                    <svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                </button>
            </div>
        </div>
    `;
    }).join('');

    lastAddedCourseId = null;
}

// تحديث النتائج (animated numeric readouts + GPU scaleX progress bar)
function updateResults(shouldAnimate = true) {
    let totalPoints = 0;
    let totalHours = 0;

    courses.forEach(course => {
        if (course.grade !== 'NP' && course.grade !== 'NF') {
            totalPoints += course.points;
            totalHours += course.hours;
        }
    });

    const gpa = totalHours > 0 ? (totalPoints / totalHours) : 0;

    // Smoothly interpolate desktop rail & mobile bottom bar numbers over 250ms
    animateNumber(document.getElementById('semesterGPA'), gpa, { decimals: 2, animate: shouldAnimate });
    animateNumber(document.getElementById('totalHours'), totalHours, { decimals: 0, animate: shouldAnimate });
    animateNumber(document.getElementById('totalPoints'), totalPoints, { decimals: 1, animate: shouldAnimate });

    animateNumber(document.getElementById('mobileSemesterGPA'), gpa, { decimals: 2, animate: shouldAnimate });
    animateNumber(document.getElementById('mobileTotalHours'), totalHours, { decimals: 0, animate: shouldAnimate });
    animateNumber(document.getElementById('mobileTotalPoints'), totalPoints, { decimals: 1, animate: shouldAnimate });

    // GPU-accelerated scaleX progress bar (desktop rail + mobile hairline)
    const ratio = Math.min(1, Math.max(0, gpa / 4));
    const scaleFill = document.getElementById('gpaScaleFill');
    const mobileScaleFill = document.getElementById('mobileGpaScaleFill');
    const progressBar = document.getElementById('gpaProgressBar');

    if (scaleFill) {
        scaleFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    if (mobileScaleFill) {
        mobileScaleFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    if (progressBar) {
        progressBar.setAttribute('aria-valuenow', gpa.toFixed(2));
    }

    // Standing label & threshold ticks
    let standingText = getTranslation('بانتظار المواد', 'No courses');
    let activeThreshold = '';
    let badgeState = '';

    if (totalHours > 0) {
        if (gpa >= 3.50) {
            standingText = getTranslation('ممتاز', 'Excellent');
            activeThreshold = 'excellent';
            badgeState = 'is-active';
        } else if (gpa >= 2.75) {
            standingText = getTranslation('جيد جداً', 'Very good');
            activeThreshold = 'vgood';
            badgeState = 'is-active';
        } else if (gpa >= 1.75) {
            standingText = getTranslation('جيد', 'Good');
            activeThreshold = 'good';
        } else if (gpa >= 1.00) {
            standingText = getTranslation('مقبول', 'Pass');
            activeThreshold = 'pass';
        } else {
            standingText = getTranslation('راسب', 'Fail');
            badgeState = 'is-warning';
        }
    }

    ['academicStanding', 'mobileAcademicStanding'].forEach(elId => {
        const el = document.getElementById(elId);
        if (!el) return;
        el.textContent = standingText;
        el.classList.remove('is-active', 'is-warning');
        if (badgeState) el.classList.add(badgeState);
    });

    const ticks = document.querySelectorAll('#scaleTicks .scale-tick');
    ticks.forEach(tick => {
        tick.classList.toggle('scale-tick-active', tick.getAttribute('data-threshold') === activeThreshold);
    });
}

function updateRailCumulativePreview(newCumulativeGPA, gpaChange) {
    const snippet = document.getElementById('railCumulativeSnippet');
    const gpaEl = document.getElementById('railCumulativeGPA');
    const deltaEl = document.getElementById('railCumulativeDelta');
    if (!snippet || !gpaEl || !deltaEl) return;

    snippet.style.display = 'flex';
    animateNumber(gpaEl, newCumulativeGPA, { decimals: 2, animate: true });
    animateNumber(deltaEl, gpaChange, { decimals: 2, showSign: true, animate: true });

    if (gpaChange > 0) {
        deltaEl.style.color = 'var(--positive)';
    } else if (gpaChange < 0) {
        deltaEl.style.color = 'var(--negative)';
    } else {
        deltaEl.style.color = 'var(--text-muted)';
    }
}

// الحساب التلقائي لـ GPA
function autoCalculateGPA() {
    const currentGPAInput = document.getElementById('currentGPA').value;
    const currentGPA = parseFloat(currentGPAInput);
    const currentHours = parseInt(document.getElementById('currentHours').value, 10);

    if (currentGPAInput.trim() === '' || isNaN(currentGPA) || isNaN(currentHours)) {
        showNotification(getTranslation('يرجى إدخال المعدل التراكمي الحالي والساعات المكتسبة', 'Please enter current GPA and earned hours'), 'error');
        return;
    }

    if (currentGPA < 0 || currentGPA > 4) {
        showNotification(getTranslation('المعدل التراكمي يجب أن يكون بين 0 و 4', 'GPA must be between 0 and 4'), 'error');
        return;
    }

    if (currentHours < 0) {
        showNotification(getTranslation('الساعات المكتسبة يجب أن تكون رقم موجب', 'Earned hours must be a positive number'), 'error');
        return;
    }

    document.getElementById('englishNotice').style.display = 'flex';

    // طرح 16 ساعة من مقررات اللغة الإنجليزية
    const adjustedHours = Math.max(0, currentHours - 16);

    let semesterPoints = 0;
    let semesterHours = 0;

    courses.forEach(course => {
        if (course.grade !== 'NP' && course.grade !== 'NF') {
            semesterPoints += course.points;
            semesterHours += course.hours;
        }
    });

    if (semesterHours === 0) {
        showNotification(getTranslation('يرجى إضافة مواد للفصل الحالي أولاً', 'Please add courses for current semester first'), 'warning');
        return;
    }

    const previousPoints = currentGPA * adjustedHours;
    const totalNewPoints = previousPoints + semesterPoints;
    const totalNewHours = adjustedHours + semesterHours;
    const newCumulativeGPA = totalNewPoints / totalNewHours;
    const gpaChange = newCumulativeGPA - currentGPA;

    renderCumulativeResult(newCumulativeGPA, totalNewHours, gpaChange);
    saveCumulativeData(currentGPA, adjustedHours, newCumulativeGPA, gpaChange);

    showNotification(getTranslation('تم الحساب التلقائي بنجاح - تم طرح 16 ساعة من مقررات اللغة الإنجليزية', 'Auto calculation completed successfully - 16 hours of English courses deducted'), 'success');
}

// الحساب اليدوي لـ GPA
function manualCalculateGPA() {
    const currentGPAInput = document.getElementById('currentGPA').value;
    const currentGPA = parseFloat(currentGPAInput);
    const currentHours = parseInt(document.getElementById('currentHours').value, 10);

    if (currentGPAInput.trim() === '' || isNaN(currentGPA) || isNaN(currentHours)) {
        showNotification(getTranslation('يرجى إدخال المعدل التراكمي الحالي والساعات المكتسبة', 'Please enter current GPA and earned hours'), 'error');
        return;
    }

    if (currentGPA < 0 || currentGPA > 4) {
        showNotification(getTranslation('المعدل التراكمي يجب أن يكون بين 0 و 4', 'GPA must be between 0 and 4'), 'error');
        return;
    }

    if (currentHours < 0) {
        showNotification(getTranslation('الساعات المكتسبة يجب أن تكون رقم موجب', 'Earned hours must be a positive number'), 'error');
        return;
    }

    document.getElementById('englishNotice').style.display = 'none';

    let semesterPoints = 0;
    let semesterHours = 0;

    courses.forEach(course => {
        if (course.grade !== 'NP' && course.grade !== 'NF') {
            semesterPoints += course.points;
            semesterHours += course.hours;
        }
    });

    if (semesterHours === 0) {
        showNotification(getTranslation('يرجى إضافة مواد للفصل الحالي أولاً', 'Please add courses for current semester first'), 'warning');
        return;
    }

    const previousPoints = currentGPA * currentHours;
    const totalNewPoints = previousPoints + semesterPoints;
    const totalNewHours = currentHours + semesterHours;
    const newCumulativeGPA = totalNewPoints / totalNewHours;
    const gpaChange = newCumulativeGPA - currentGPA;

    renderCumulativeResult(newCumulativeGPA, totalNewHours, gpaChange);
    saveCumulativeData(currentGPA, currentHours, newCumulativeGPA, gpaChange);

    showNotification(getTranslation('تم الحساب اليدوي بنجاح - لم يتم طرح أي ساعات', 'Manual calculation completed successfully - no hours deducted'), 'success');
}

function renderCumulativeResult(newCumulativeGPA, totalNewHours, gpaChange) {
    const resultsBox = document.getElementById('cumulativeResults');
    if (resultsBox) resultsBox.style.display = 'block';

    animateNumber(document.getElementById('newCumulativeGPA'), newCumulativeGPA, { decimals: 2, animate: true });
    animateNumber(document.getElementById('totalCumulativeHours'), totalNewHours, { decimals: 0, animate: true });

    const gpaChangeElement = document.getElementById('gpaChange');
    const changeDescriptionElement = document.getElementById('changeDescription');

    animateNumber(gpaChangeElement, gpaChange, { decimals: 2, showSign: true, animate: true });

    if (gpaChange > 0) {
        gpaChangeElement.className = 'gpa-change positive';
        changeDescriptionElement.textContent = getTranslation('ارتفاع في المعدل التراكمي', 'GPA increase');
    } else if (gpaChange < 0) {
        gpaChangeElement.className = 'gpa-change negative';
        changeDescriptionElement.textContent = getTranslation('انخفاض في المعدل التراكمي', 'GPA decrease');
    } else {
        gpaChangeElement.className = 'gpa-change neutral';
        changeDescriptionElement.textContent = getTranslation('لا يوجد تغيير في المعدل', 'No change in GPA');
    }

    updateRailCumulativePreview(newCumulativeGPA, gpaChange);
}

// حساب GPA التراكمي (الوظيفة الأصلية - محفوظة للتوافق)
function calculateCumulative() {
    manualCalculateGPA();
}

// حفظ بيانات GPA التراكمي
function saveCumulativeData(currentGPA, currentHours, newGPA, change) {
    const cumulativeData = {
        currentGPA: currentGPA,
        currentHours: currentHours,
        newGPA: newGPA,
        change: change,
        date: new Date().toLocaleString('ar-SA')
    };

    localStorage.setItem('seuGpaCumulative', JSON.stringify(cumulativeData));
}

// مسح جميع الحقول (keeps focus on courseName when rapid-entering)
function clearInputs(refocusName = false) {
    const nameInput = document.getElementById('courseName');
    const hoursSelect = document.getElementById('courseHours');
    if (nameInput) nameInput.value = '';
    if (hoursSelect) hoursSelect.value = '3';
    updateGradeOptions();
    if (refocusName && nameInput) {
        nameInput.focus();
    }
}

// مسح الكل
function clearAll() {
    if (courses.length === 0) {
        showNotification(getTranslation('لا توجد مواد لحذفها', 'No courses to delete'), 'info');
        return;
    }

    if (confirm(getTranslation('هل أنت متأكد من حذف جميع المواد؟', 'Are you sure you want to delete all courses?'))) {
        courses = [];
        courseId = 1;
        editingCourseId = null;
        setSubmitButtonMode('add');
        updateCoursesList();
        updateResults(true);
        saveToLocalStorage();

        const cumResults = document.getElementById('cumulativeResults');
        if (cumResults) cumResults.style.display = 'none';
        const railSnippet = document.getElementById('railCumulativeSnippet');
        if (railSnippet) railSnippet.style.display = 'none';

        showNotification(getTranslation('تم حذف جميع المواد بنجاح', 'All courses deleted successfully'), 'success');
    }
}

// حفظ النتائج
function saveResults() {
    if (courses.length === 0) {
        showNotification(getTranslation('لا توجد مواد لحفظها', 'No courses to save'), 'info');
        return;
    }

    let totalPoints = 0;
    let totalHours = 0;
    courses.forEach(c => {
        if (c.grade !== 'NP' && c.grade !== 'NF') {
            totalPoints += c.points;
            totalHours += c.hours;
        }
    });
    const exactGpa = totalHours > 0 ? Number((totalPoints / totalHours).toFixed(2)) : 0;

    const results = {
        version: "1.0",
        university: "جامعة الأمير مساعد بن عبدالرحمن",
        college: "كلية الحوسبة والمعلوماتية",
        developer: "طلاب كلية الحوسبة",
        exportDate: new Date().toISOString(),
        exportDateArabic: new Date().toLocaleString('ar-SA'),
        semesterData: {
            courses: courses,
            gpa: exactGpa,
            totalHours: totalHours,
            totalPoints: Number(totalPoints.toFixed(1))
        },
        cumulativeData: {
            currentGPA: parseFloat(document.getElementById('currentGPA').value) || 0,
            currentHours: parseInt(document.getElementById('currentHours').value, 10) || 0,
            newGPA: parseFloat(document.getElementById('newCumulativeGPA').textContent) || 0,
            totalCumulativeHours: parseInt(document.getElementById('totalCumulativeHours').textContent, 10) || 0
        },
        metadata: {
            totalCourses: courses.length,
            coursesWithGrades: courses.filter(c => c.grade !== 'NP' && c.grade !== 'NF').length,
            coursesWithNP: courses.filter(c => c.grade === 'NP').length,
            coursesWithNF: courses.filter(c => c.grade === 'NF').length
        }
    };

    localStorage.setItem('seuGpaResults', JSON.stringify(results));

    const dataStr = JSON.stringify(results, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `PMAU_GPA_Results_${new Date().toISOString().split('T')[0]}.json`;
    link.click();

    URL.revokeObjectURL(url);

    showNotification(getTranslation('تم حفظ النتائج بنجاح', 'Results saved successfully'), 'success');
}

// استيراد البيانات
function importData(input) {
    const file = input.files[0];
    if (!file) {
        return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const importedData = JSON.parse(e.target.result);

            if (!importedData.semesterData?.courses) {
                showNotification(getTranslation('ملف غير صالح - يرجى التأكد من أن الملف يحتوي على بيانات صحيحة', 'Invalid file - please ensure the file contains valid data'), 'error');
                return;
            }

            courses.length = 0;
            importedData.semesterData.courses.forEach(course => {
                courses.push({
                    id: courseId++,
                    name: course.name,
                    isDefaultName: isDefaultCourseName(course),
                    hours: course.hours,
                    grade: String(course.grade),
                    points: calculatePoints(String(course.grade), course.hours)
                });
            });

            if (importedData.cumulativeData) {
                document.getElementById('currentGPA').value = importedData.cumulativeData.currentGPA || '';
                document.getElementById('currentHours').value = importedData.cumulativeData.currentHours || '';
            }

            updateCoursesList();
            updateResults(true);
            saveToLocalStorage();

            const courseCount = importedData.semesterData.courses.length;
            const gpa = importedData.semesterData.gpa;
            showNotification(getTranslation(`تم استيراد ${courseCount} مادة بنجاح - GPA: ${gpa}`, `${courseCount} courses imported successfully - GPA: ${gpa}`), 'success');

            if (importedData.cumulativeData?.currentGPA > 0) {
                calculateCumulative();
            }

        } catch (error) {
            console.error('خطأ في قراءة الملف:', error);
            showNotification(getTranslation('خطأ في قراءة الملف - يرجى التأكد من صحة الملف', 'Error reading file - please check file validity'), 'error');
        }
    };

    reader.readAsText(file);
    input.value = '';
}

// الحفظ في localStorage
function saveToLocalStorage() {
    localStorage.setItem('seuGpaCourses', JSON.stringify(courses));
    localStorage.setItem('seuGpaCourseId', courseId.toString());
}

// التحميل من localStorage
function loadFromLocalStorage() {
    const savedCourses = localStorage.getItem('seuGpaCourses');
    const savedCourseId = localStorage.getItem('seuGpaCourseId');

    if (savedCourses) {
        try {
            courses = JSON.parse(savedCourses);
        } catch (e) {
            courses = [];
        }
    }

    if (savedCourseId) {
        courseId = parseInt(savedCourseId, 10) || 1;
    }
}

// الحصول على نص الدرجة
function getGradeText(grade) {
    if (grade === 'NP') {
        return `NP (${getTranslation('ناجح', 'Pass')})`;
    } else if (grade === 'NF') {
        return `NF (${getTranslation('راسب', 'Fail')})`;
    } else {
        const gradeMap3Hours = {
            '12': 'A+',
            '11.3': 'A',
            '10.5': 'B+',
            '9': 'B',
            '7.5': 'C+',
            '6': 'C',
            '4.5': 'D+',
            '3': 'D',
            '0': 'F'
        };

        const gradeMap2Hours = {
            '8': 'A+',
            '7.5': 'A',
            '7': 'B+',
            '6': 'B',
            '5': 'C+',
            '4': 'C',
            '3': 'D+',
            '2': 'D',
            '0': 'F'
        };

        return gradeMap3Hours[grade] || gradeMap2Hours[grade] || grade;
    }
}

// إظهار الإشعارات
function showNotification(message, type = 'info') {
    const existingNotifications = document.querySelectorAll('.notification');
    existingNotifications.forEach(notification => notification.remove());

    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.setAttribute('role', 'status');
    notification.innerHTML = `
        <div class="notification-content">
            ${getNotificationIcon(type)}
            <span>${escapeHtml(message)}</span>
        </div>
        <button type="button" class="notification-close" onclick="this.parentElement.remove()" aria-label="${getTranslation('إغلاق', 'Close')}">
            <svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
        if (notification.parentElement) {
            notification.remove();
        }
    }, 3600);
}

// الحصول على أيقونة الإشعار (Lucide 16px, stroke 1.5)
function getNotificationIcon(type) {
    const icons = {
        'success': '<svg class="icon" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
        'error': '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>',
        'warning': '<svg class="icon" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
        'info': '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>'
    };
    return icons[type] || icons.info;
}

// تحديث قائمة الدرجات حسب عدد الساعات
const courseHoursSelectEl = document.getElementById('courseHours');
if (courseHoursSelectEl) {
    courseHoursSelectEl.addEventListener('change', updateGradeOptions);
}

// تحديث خيارات الدرجات حسب عدد الساعات
function updateGradeOptions() {
    const courseHours = document.getElementById('courseHours').value;
    const courseGrade = document.getElementById('courseGrade');
    if (!courseGrade) return;

    courseGrade.innerHTML = '';

    const list = GRADE_OPTIONS_BY_HOURS[courseHours] || GRADE_OPTIONS_BY_HOURS['3'];
    list.forEach(grade => {
        const option = document.createElement('option');
        const enText = grade.text.replace('(ناجح)', '(Pass)').replace('(راسب)', '(Fail)');
        option.value = grade.value;
        option.textContent = getTranslation(grade.text, enText);
        option.setAttribute('data-ar', grade.text);
        option.setAttribute('data-en', enText);
        courseGrade.appendChild(option);
    });
}

let pdfArabicSupportInitPromise = null;
let pdfArabicSupportReady = false;

function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${src}"]`);
        if (existing) {
            if (existing.getAttribute('data-loaded') === 'true') {
                resolve();
                return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error(`Failed to load script: ${src}`)), { once: true });
            return;
        }

        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => {
            script.setAttribute('data-loaded', 'true');
            resolve();
        };
        script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
        document.head.appendChild(script);
    });
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode.apply(null, chunk);
    }
    return btoa(binary);
}

async function ensureArabicPdfSupport(jsPDF, doc) {
    if (pdfArabicSupportReady) {
        return true;
    }

    if (!pdfArabicSupportInitPromise) {
        pdfArabicSupportInitPromise = (async () => {
            const utf8PluginUrl = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.plugin.utf8.min.js';
            const arabicPluginUrl = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.plugin.arabic.min.js';
            const arabicFontUrl = 'https://unpkg.com/@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.ttf';

            await loadScriptOnce(utf8PluginUrl);

            if (!jsPDF.API.processArabic) {
                await loadScriptOnce(arabicPluginUrl);
            }

            const fontResponse = await fetch(arabicFontUrl);
            if (!fontResponse.ok) {
                throw new Error('Arabic font request failed');
            }

            const fontBuffer = await fontResponse.arrayBuffer();
            const fontBase64 = arrayBufferToBase64(fontBuffer);
            doc.addFileToVFS('NotoNaskhArabic-Regular.ttf', fontBase64);
            doc.addFont('NotoNaskhArabic-Regular.ttf', 'NotoNaskhArabic', 'normal', 'Identity-H');

            pdfArabicSupportReady = true;
            return true;
        })();
    }

    try {
        await pdfArabicSupportInitPromise;
        return true;
    } catch (error) {
        console.warn('Arabic PDF support fallback:', error);
        return false;
    }
}

function escapeHtml(value) {
    if (value == null) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function openNativePrintReport(isArabic) {
    const semesterGPA = document.getElementById('semesterGPA')?.textContent || '0.00';
    const totalHours = document.getElementById('totalHours')?.textContent || '0';
    const totalPoints = document.getElementById('totalPoints')?.textContent || '0.0';
    const cumulativeResultsEl = document.getElementById('cumulativeResults');
    const currentGPAInputEl = document.getElementById('currentGPA');

    let cumulativeGPADisplay = isArabic ? 'غير محسوب' : 'Not Calculated';
    if (cumulativeResultsEl && cumulativeResultsEl.style.display !== 'none') {
        cumulativeGPADisplay = document.getElementById('newCumulativeGPA')?.textContent || cumulativeGPADisplay;
    } else if (currentGPAInputEl && currentGPAInputEl.value) {
        cumulativeGPADisplay = currentGPAInputEl.value;
    }

    const coursesRows = courses.length
        ? courses.map((course) => `
            <tr>
                <td>${escapeHtml(getCourseDisplayName(course))}</td>
                <td class="mono">${escapeHtml(course.hours)}</td>
                <td class="mono">${escapeHtml(getGradeText(course.grade))}</td>
                <td class="mono">${escapeHtml(course.grade === 'NP' || course.grade === 'NF' ? '--' : course.points.toFixed(1))}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="4" class="muted">${isArabic ? 'لا توجد مواد مضافة' : 'No courses added'}</td></tr>`;

    const titleMain = isArabic ? 'جامعة الأمير مساعد بن عبدالرحمن' : 'Prince Musaad bin Abdulrahman University';
    const titleSub = isArabic ? 'كلية الحوسبة والمعلوماتية' : 'College of Computing and Informatics';
    const reportTitle = isArabic ? 'تقرير المعدل التراكمي' : 'GPA Report';
    const printDateLabel = isArabic ? 'تاريخ الطباعة' : 'Print Date';
    const coursesTitle = isArabic ? 'تفاصيل المواد' : 'Course Details';

    const html = `<!DOCTYPE html>
<html lang="${isArabic ? 'ar' : 'en'}" dir="${isArabic ? 'rtl' : 'ltr'}">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(reportTitle)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet">
    <style>
        :root { --ink:#09090B; --accent:#4F46E5; --text:#18181B; --muted:#71717A; --soft:#F4F4F5; --line:#E4E4E7; }
        * { box-sizing: border-box; }
        body { margin:0; background:#fff; color:var(--text); font-family:${isArabic ? '"IBM Plex Sans Arabic", sans-serif' : '"Inter", sans-serif'}; }
        .mono { font-family:"JetBrains Mono", monospace; font-variant-numeric: tabular-nums; }
        .page { width:210mm; min-height:297mm; margin:0 auto; background:#fff; }
        .header { background:var(--ink); color:#FAFAFA; padding:12mm; display:flex; align-items:center; justify-content:space-between; gap:8mm; }
        .brand { display:flex; align-items:center; gap:5mm; }
        .logo-tile { width:14mm; height:14mm; border-radius:3mm; background:#18181B; border:1px solid #27272A; display:flex; align-items:center; justify-content:center; }
        .headtxt h1 { margin:0; font-size:6.5mm; font-weight:600; }
        .headtxt p { margin:1.5mm 0 0; font-size:3.8mm; color:#A1A1AA; }
        .scale-tag { font-size:3.5mm; color:#A1A1AA; border:1px solid #27272A; padding:1.5mm 3mm; border-radius:2mm; }
        .content { padding:12mm; }
        .top-meta { display:flex; justify-content:space-between; align-items:baseline; padding-bottom:5mm; border-bottom:1px solid var(--line); margin-bottom:8mm; }
        h2 { margin:0; font-size:6.5mm; font-weight:600; }
        .date { color:var(--muted); font-size:3.5mm; }
        .hero-card { background:var(--soft); border:1px solid var(--line); border-radius:3mm; padding:6mm; text-align:center; margin-bottom:6mm; }
        .hero-card .label { color:var(--muted); font-size:3.5mm; font-weight:500; }
        .hero-card .val { color:var(--ink); font-size:12mm; font-weight:600; line-height:1.15; margin-top:2mm; }
        .stats { display:grid; grid-template-columns:repeat(4,1fr); gap:3mm; margin-bottom:8mm; }
        .stat { border:1px solid var(--line); border-radius:2.5mm; padding:4mm 2mm; text-align:center; }
        .stat .v { font-size:6.5mm; font-weight:600; color:var(--ink); }
        .stat .k { font-size:3.2mm; color:var(--muted); margin-top:1mm; }
        .section-title { font-size:4.5mm; font-weight:600; color:var(--ink); margin:6mm 0 3mm; }
        table { width:100%; border-collapse:collapse; font-size:3.6mm; }
        th { background:var(--soft); color:var(--muted); font-weight:500; padding:2.8mm 3mm; border:1px solid var(--line); text-align:start; }
        td { padding:2.8mm 3mm; border:1px solid var(--line); }
        .muted { color:var(--muted); text-align:center; }
        .footer { margin-top:10mm; padding-top:4mm; border-top:1px solid var(--line); color:var(--muted); font-size:3.2mm; text-align:center; }
        @media print {
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .page { margin:0; }
        }
    </style>
</head>
<body>
    <div class="page">
        <div class="header">
            <div class="brand">
                <div class="logo-tile">
                    <svg width="26" height="26" viewBox="0 0 256 256" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M32 152 L152 32 H212 L92 152 Z" fill="#818CF8"/>
                        <path d="M32 180 H152 V224 H32 Z M180 100 L224 56 V224 H180 Z" fill="#FAFAFA"/>
                    </svg>
                </div>
                <div class="headtxt">
                    <h1>${escapeHtml(titleMain)}</h1>
                    <p>${escapeHtml(titleSub)}</p>
                </div>
            </div>
            <div class="scale-tag mono">PMAU · 4.00</div>
        </div>
        <div class="content">
            <div class="top-meta">
                <h2>${escapeHtml(reportTitle)}</h2>
                <div class="date">${escapeHtml(printDateLabel)}: <span class="mono">${new Date().toLocaleDateString(isArabic ? 'ar-SA' : 'en-US')}</span></div>
            </div>

            <div class="hero-card">
                <div class="label">${escapeHtml(isArabic ? 'المعدل الفصلي (GPA)' : 'Semester GPA')}</div>
                <div class="val mono">${escapeHtml(semesterGPA)} <span style="font-size:4.5mm;color:var(--muted);">/ 4.00</span></div>
            </div>

            <div class="stats">
                <div class="stat"><div class="v mono">${escapeHtml(totalHours)}</div><div class="k">${escapeHtml(isArabic ? 'إجمالي الساعات' : 'Total Hours')}</div></div>
                <div class="stat"><div class="v mono">${escapeHtml(totalPoints)}</div><div class="k">${escapeHtml(isArabic ? 'إجمالي النقاط' : 'Total Points')}</div></div>
                <div class="stat"><div class="v mono">${escapeHtml(String(courses.length))}</div><div class="k">${escapeHtml(isArabic ? 'عدد المواد' : 'Total Courses')}</div></div>
                <div class="stat"><div class="v mono">${escapeHtml(cumulativeGPADisplay)}</div><div class="k">${escapeHtml(isArabic ? 'المعدل التراكمي' : 'Cumulative GPA')}</div></div>
            </div>

            <div class="section-title">${escapeHtml(coursesTitle)}</div>
            <table>
                <thead>
                    <tr>
                        <th>${escapeHtml(isArabic ? 'اسم المادة' : 'Course Name')}</th>
                        <th>${escapeHtml(isArabic ? 'الساعات' : 'Hours')}</th>
                        <th>${escapeHtml(isArabic ? 'الدرجة' : 'Grade')}</th>
                        <th>${escapeHtml(isArabic ? 'النقاط' : 'Points')}</th>
                    </tr>
                </thead>
                <tbody>
                    ${coursesRows}
                </tbody>
            </table>

            <div class="footer">${escapeHtml(isArabic ? 'تم إنشاء هذا التقرير بواسطة حاسبة GPA - جامعة الأمير مساعد بن عبدالرحمن' : 'Generated by GPA Calculator - Prince Musaad bin Abdulrahman University')}</div>
        </div>
    </div>
</body>
</html>`;

    const printWindow = window.open('', '_blank', 'width=1000,height=900');
    if (!printWindow) {
        showNotification(getTranslation('تعذر فتح نافذة الطباعة', 'Unable to open print window'), 'error');
        return;
    }

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();

    const triggerPrint = () => {
        try {
            printWindow.focus();
            printWindow.print();
        } catch (error) {
            console.warn('Native print failed:', error);
        }
    };

    if (printWindow.document.readyState === 'complete') {
        setTimeout(triggerPrint, 350);
    } else {
        printWindow.addEventListener('load', () => setTimeout(triggerPrint, 350), { once: true });
    }
}

// دالة طباعة PDF محسنة
async function printResultsPDF() {
    if (!window.jspdf) {
        showNotification(getTranslation('جاري تحميل مكتبة PDF...', 'Loading PDF library...'), 'info');
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
        script.onload = () => { printResultsPDF(); };
        document.head.appendChild(script);
        return;
    }

    const { jsPDF } = window.jspdf;
    const isArabic = currentLanguage === 'ar';

    if (isArabic) {
        openNativePrintReport(true);
        return;
    }

    const doc = new jsPDF({
        orientation: 'p',
        unit: 'mm',
        format: 'a4'
    });

    const colors = {
        primary: [9, 9, 11],
        secondary: [79, 70, 229],
        text: [24, 24, 27],
        lightGray: [244, 244, 245],
        darkGray: [113, 113, 122]
    };

    let y = 20;

    doc.setFillColor(...colors.primary);
    doc.rect(0, 0, 210, 35, 'F');

    doc.setFillColor(255, 255, 255);
    doc.roundedRect(17, 10, 15, 15, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...colors.primary);
    doc.text('4.00', 24.5, 19, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.text('Prince Musaad bin Abdulrahman University', 38, 16, { align: 'left' });
    doc.setFontSize(10);
    doc.setTextColor(161, 161, 170);
    doc.text('College of Computing and Informatics · PMAU 4.00 Ledger', 38, 24, { align: 'left' });

    y = 48;

    doc.setTextColor(...colors.text);
    doc.setFontSize(18);
    doc.text('GPA Report', 105, y, { align: 'center' });
    y += 10;

    doc.setFontSize(10);
    doc.setTextColor(...colors.darkGray);
    const date = new Date().toLocaleDateString('en-US');
    doc.text('Print Date: ' + date, 105, y, { align: 'center' });
    y += 12;

    doc.setDrawColor(...colors.secondary);
    doc.setLineWidth(0.4);
    doc.line(20, y, 190, y);
    y += 10;

    doc.setFillColor(...colors.lightGray);
    doc.roundedRect(20, y, 170, 25, 3, 3, 'F');

    doc.setFontSize(11);
    doc.setTextColor(...colors.darkGray);
    doc.text('Semester GPA', 105, y + 8, { align: 'center' });

    doc.setFontSize(22);
    doc.setTextColor(...colors.primary);
    const semesterGPA = document.getElementById('semesterGPA').textContent;
    doc.text(`${semesterGPA} / 4.00`, 105, y + 20, { align: 'center' });

    y += 34;

    const totalHours = document.getElementById('totalHours').textContent;
    const totalPoints = document.getElementById('totalPoints').textContent;

    const cumulativeResultsEl = document.getElementById('cumulativeResults');
    const currentGPAInputEl = document.getElementById('currentGPA');
    let cumulativeGPADisplay = 'Not Calculated';

    if (cumulativeResultsEl && cumulativeResultsEl.style.display !== 'none') {
        cumulativeGPADisplay = document.getElementById('newCumulativeGPA').textContent;
    } else if (currentGPAInputEl && currentGPAInputEl.value) {
        cumulativeGPADisplay = currentGPAInputEl.value;
    }

    const statsData = [
        { title: 'Total Hours', value: totalHours },
        { title: 'Total Points', value: totalPoints },
        { title: 'Total Courses', value: courses.length.toString() },
        { title: 'Cumulative GPA', value: cumulativeGPADisplay }
    ];

    const cardWidth = 40;
    const cardSpacing = 42.5;
    const startX = 20;

    for (let i = 0; i < 4; i++) {
        const x = startX + (i * cardSpacing);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(228, 228, 231);
        doc.roundedRect(x, y, cardWidth, 26, 2, 2, 'FD');

        doc.setFontSize(13);
        doc.setTextColor(...colors.primary);
        const displayValue = statsData[i].value.length > 10 ? statsData[i].value.substring(0, 8) + '..' : statsData[i].value;
        doc.text(displayValue, x + cardWidth / 2, y + 12, { align: 'center' });

        doc.setFontSize(7.5);
        doc.setTextColor(...colors.darkGray);
        doc.text(statsData[i].title, x + cardWidth / 2, y + 21, { align: 'center' });
    }

    y += 38;

    if (courses.length > 0) {
        doc.setFontSize(13);
        doc.setTextColor(...colors.primary);
        doc.text('Course Details', 20, y, { align: 'left' });
        y += 8;

        doc.setFillColor(...colors.primary);
        doc.rect(20, y, 170, 8, 'F');

        doc.setFontSize(9);
        doc.setTextColor(255, 255, 255);

        const headers = ['Course Name', 'Hours', 'Grade', 'Points'];
        const colWidths = [85, 25, 30, 30];
        let colX = 20;

        headers.forEach((header, i) => {
            doc.text(header, colX + 2, y + 5.5);
            colX += colWidths[i];
        });

        y += 8;
        doc.setTextColor(...colors.text);
        doc.setFontSize(8.5);

        courses.forEach((course, index) => {
            if (index % 2 === 0) {
                doc.setFillColor(...colors.lightGray);
                doc.rect(20, y, 170, 7, 'F');
            }

            const rowData = [
                getCourseDisplayName(course),
                course.hours.toString(),
                getGradeText(course.grade),
                course.grade === 'NP' || course.grade === 'NF' ? '--' : course.points.toFixed(1)
            ];

            colX = 20;
            rowData.forEach((data, i) => {
                doc.text(data, colX + 2, y + 5);
                colX += colWidths[i];
            });

            y += 7;
            if (y > 260) {
                doc.addPage();
                y = 20;
            }
        });

        y += 10;
    }

    if (y > 220) {
        doc.addPage();
        y = 20;
    }

    doc.setDrawColor(228, 228, 231);
    doc.line(20, y, 190, y);
    y += 12;

    doc.setFontSize(14);
    doc.setTextColor(...colors.primary);
    doc.text('Cumulative GPA', 105, y, { align: 'center' });
    y += 10;

    const cumulativeResultsSection = document.getElementById('cumulativeResults');
    const currentGPAField = document.getElementById('currentGPA');
    const currentHoursField = document.getElementById('currentHours');

    if (cumulativeResultsSection && cumulativeResultsSection.style.display !== 'none') {
        doc.setFillColor(...colors.secondary);
        doc.roundedRect(20, y, 170, 18, 3, 3, 'F');

        doc.setFontSize(10);
        doc.setTextColor(255, 255, 255);
        doc.text('New Cumulative GPA', 105, y + 6.5, { align: 'center' });

        doc.setFontSize(16);
        doc.text(document.getElementById('newCumulativeGPA').textContent, 105, y + 14.5, { align: 'center' });
        y += 24;

        const cumulativeData = [
            { label: 'Previous Cumulative GPA:', value: currentGPAField.value || '0.00' },
            { label: 'Previous Hours:', value: currentHoursField.value || '0' },
            { label: 'New Hours:', value: totalHours },
            { label: 'Total Hours:', value: document.getElementById('totalCumulativeHours').textContent },
            { label: 'GPA Change:', value: document.getElementById('gpaChange').textContent }
        ];

        doc.setFillColor(...colors.lightGray);
        doc.rect(20, y, 170, 5 * 8, 'F');
        doc.setFontSize(9.5);

        cumulativeData.forEach((item, index) => {
            const rowY = y + 5 + (index * 8);
            if (index % 2 === 1) {
                doc.setFillColor(255, 255, 255);
                doc.rect(20, rowY - 2, 170, 8, 'F');
            }
            doc.setTextColor(...colors.text);
            doc.text(item.label, 25, rowY + 3, { align: 'left' });
            doc.setTextColor(...colors.secondary);
            doc.text(item.value, 185, rowY + 3, { align: 'right' });
        });
    } else if (currentGPAField.value || currentHoursField.value) {
        doc.setFillColor(...colors.lightGray);
        doc.roundedRect(20, y, 170, 22, 3, 3, 'F');
        doc.setFontSize(10);
        doc.setTextColor(...colors.darkGray);
        doc.text(`Current GPA: ${currentGPAField.value || 'N/A'}   ·   Current Hours: ${currentHoursField.value || 'N/A'}`, 105, y + 13, { align: 'center' });
    } else {
        doc.setFillColor(...colors.lightGray);
        doc.roundedRect(20, y, 170, 18, 3, 3, 'F');
        doc.setFontSize(10);
        doc.setTextColor(...colors.darkGray);
        doc.text('No Cumulative GPA Data Entered', 105, y + 11, { align: 'center' });
    }

    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setDrawColor(...colors.lightGray);
        doc.line(20, 280, 190, 280);
        doc.setFontSize(8);
        doc.setTextColor(...colors.darkGray);
        doc.text('Generated by GPA Calculator - Prince Musaad bin Abdulrahman University', 105, 285, { align: 'center' });
        doc.text(`Page ${i} of ${pageCount}`, 185, 290, { align: 'right' });
    }

    const fileName = `PMAU_GPA_Report_${new Date().toISOString().split('T')[0]}.pdf`;
    doc.save(fileName);

    showNotification(getTranslation('تم إنشاء ملف PDF بنجاح', 'PDF file generated successfully'), 'success');
}

// حساب المعدل المطلوب
function calculateTargetGPA() {
    const currentGPA = parseFloat(document.getElementById('targetCurrentGPA').value);
    const currentHours = parseInt(document.getElementById('targetCurrentHours').value, 10);
    const targetGPA = parseFloat(document.getElementById('targetDesiredGPA').value);

    if (isNaN(currentGPA) || isNaN(currentHours) || isNaN(targetGPA)) {
        showNotification(getTranslation('يرجى إدخال جميع البيانات المطلوبة', 'Please enter all required data'), 'error');
        return;
    }

    if (currentGPA < 0 || currentGPA > 4 || targetGPA < 0 || targetGPA > 4) {
        showNotification(getTranslation('المعدل يجب أن يكون بين 0 و 4', 'GPA must be between 0 and 4'), 'error');
        return;
    }

    if (currentHours < 0) {
        showNotification(getTranslation('الساعات يجب أن تكون رقم موجب', 'Hours must be a positive number'), 'error');
        return;
    }

    // خصم 16 ساعة من مقررات اللغة الإنجليزية
    const adjustedHours = Math.max(0, currentHours - 16);
    const currentPoints = currentGPA * adjustedHours;

    const targetNotice = document.getElementById('targetEnglishNotice');
    if (targetNotice) {
        targetNotice.style.display = 'flex';
    }

    document.getElementById('targetGPAResults').style.display = 'block';

    const summaryDiv = document.getElementById('targetSummary');
    const summaryText = document.getElementById('targetSummaryText');
    const warningDiv = document.getElementById('targetWarning');
    const warningText = document.getElementById('targetWarningText');
    const scenariosGrid = document.getElementById('scenariosGrid');

    if (currentGPA >= targetGPA) {
        summaryDiv.style.borderInlineStartColor = 'var(--positive)';
        summaryText.textContent = getTranslation(
            `معدلك الحالي (${currentGPA.toFixed(2)}) يساوي أو يفوق المعدل المستهدف (${targetGPA.toFixed(2)})`,
            `Your current GPA (${currentGPA.toFixed(2)}) already meets or exceeds your target (${targetGPA.toFixed(2)})`
        );
        scenariosGrid.innerHTML = '';
        warningDiv.style.display = 'none';
        return;
    }

    const grades = [
        { name: 'A+', gpa: 4.0, points3: 12, points2: 8 },
        { name: 'A', gpa: 3.75, points3: 11.3, points2: 7.5 },
        { name: 'B+', gpa: 3.5, points3: 10.5, points2: 7 },
        { name: 'B', gpa: 3.0, points3: 9, points2: 6 },
        { name: 'C+', gpa: 2.5, points3: 7.5, points2: 5 },
        { name: 'C', gpa: 2.0, points3: 6, points2: 4 }
    ];

    let scenarios = [];
    let isPossible = false;

    for (const grade of grades) {
        const gpaDiff = grade.gpa - targetGPA;

        if (gpaDiff <= 0) {
            continue;
        }

        const neededPointsDiff = targetGPA * adjustedHours - currentPoints;
        const requiredHours = Math.ceil(neededPointsDiff / gpaDiff);

        if (requiredHours > 0 && requiredHours <= 200) {
            isPossible = true;
            const requiredCourses3Hours = Math.ceil(requiredHours / 3);
            const requiredCourses2Hours = Math.ceil(requiredHours / 2);

            scenarios.push({
                grade: grade.name,
                gpa: grade.gpa,
                hours: requiredHours,
                courses3: requiredCourses3Hours,
                courses2: requiredCourses2Hours
            });
        }
    }

    const mixedScenario = calculateMixedScenario(currentPoints, adjustedHours, targetGPA);

    if (isPossible && scenarios.length > 0) {
        const bestScenario = scenarios[0];
        summaryDiv.style.borderInlineStartColor = 'var(--accent-ink)';
        summaryText.textContent = getTranslation(
            `للوصول من ${currentGPA.toFixed(2)} إلى ${targetGPA.toFixed(2)}، أقصر مسار هو ${bestScenario.hours} ساعة بتقدير ${bestScenario.grade} (${bestScenario.courses3} مادة من 3 ساعات)`,
            `To move from ${currentGPA.toFixed(2)} to ${targetGPA.toFixed(2)}, the shortest path is ${bestScenario.hours} hours at ${bestScenario.grade} (${bestScenario.courses3} three-hour courses)`
        );

        const allHours = scenarios.map(s => s.hours);
        if (mixedScenario) allHours.push(mixedScenario.totalHours);
        const maxHours = Math.max(...allHours, 1);

        let scenariosHTML = '';

        scenarios.forEach((scenario, idx) => {
            const totalPoints = (scenario.hours * scenario.gpa).toFixed(1);
            const barScale = Math.max(0.12, scenario.hours / maxHours);
            const isLead = idx === 0;

            scenariosHTML += `
                <div class="path-row ${isLead ? 'path-row-lead' : ''}">
                    <div class="flex flex-wrap items-center justify-between gap-3 mb-2">
                        <div class="flex items-center gap-3">
                            <span class="grade-chip ${isLead ? '' : 'grade-chip-neutral'}"><bdi dir="ltr">${scenario.grade}</bdi></span>
                            <span class="text-sm font-medium" style="color: var(--text-primary);">
                                <bdi dir="ltr" class="tabular">${scenario.hours}</bdi> ${getTranslation('ساعة', 'hours')}
                            </span>
                            ${isLead ? `<span class="text-xs font-medium" style="color: var(--accent-ink);">${getTranslation('أقصر مسار', 'Shortest path')}</span>` : ''}
                        </div>
                        <div class="flex flex-wrap items-center gap-2.5 text-xs" style="color: var(--text-muted);">
                            <span><bdi dir="ltr" class="tabular">${scenario.courses3}</bdi> ${getTranslation('مادة (3 س)', 'courses (3h)')}</span>
                            <span aria-hidden="true">·</span>
                            <span><bdi dir="ltr" class="tabular">${scenario.courses2}</bdi> ${getTranslation('مادة (2 س)', 'courses (2h)')}</span>
                            <span aria-hidden="true">·</span>
                            <span><bdi dir="ltr" class="tabular">${totalPoints}</bdi> ${getTranslation('نقطة', 'pts')}</span>
                        </div>
                    </div>
                    <div class="path-bar-track">
                        <div class="path-bar-fill" style="transform: scaleX(${barScale.toFixed(4)});"></div>
                    </div>
                </div>
            `;
        });

        if (mixedScenario) {
            const mixedScale = Math.max(0.12, mixedScenario.totalHours / maxHours);
            scenariosHTML += `
                <div class="path-row">
                    <div class="flex flex-wrap items-center justify-between gap-3 mb-2">
                        <div class="flex items-center gap-3">
                            <span class="grade-chip grade-chip-neutral"><bdi dir="ltr">A+ / A</bdi></span>
                            <span class="text-sm font-medium" style="color: var(--text-primary);">
                                <bdi dir="ltr" class="tabular">${mixedScenario.totalHours}</bdi> ${getTranslation('ساعة', 'hours')}
                            </span>
                            <span class="text-xs" style="color: var(--text-muted);">${getTranslation('مسار مختلط', 'Mixed path')}</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-2.5 text-xs" style="color: var(--text-muted);">
                            <span><bdi dir="ltr" class="tabular">${mixedScenario.aPlus}</bdi> <bdi dir="ltr">A+</bdi></span>
                            <span aria-hidden="true">·</span>
                            <span><bdi dir="ltr" class="tabular">${mixedScenario.a}</bdi> <bdi dir="ltr">A</bdi></span>
                        </div>
                    </div>
                    <div class="path-bar-track">
                        <div class="path-bar-fill" style="transform: scaleX(${mixedScale.toFixed(4)});"></div>
                    </div>
                </div>
            `;
        }

        scenariosGrid.innerHTML = scenariosHTML;
        warningDiv.style.display = 'none';

    } else {
        summaryDiv.style.borderInlineStartColor = 'var(--negative)';
        summaryText.textContent = getTranslation(
            `الوصول من ${currentGPA.toFixed(2)} إلى ${targetGPA.toFixed(2)} يتجاوز 200 ساعة أو غير ممكن بالمقررات الجديدة وحدها`,
            `Moving from ${currentGPA.toFixed(2)} to ${targetGPA.toFixed(2)} requires more than 200 hours or cannot be reached with new courses alone`
        );
        scenariosGrid.innerHTML = '';

        warningDiv.style.display = 'flex';
        warningText.textContent = getTranslation(
            'قد تحتاج لإعادة بعض المقررات السابقة أو مراجعة المرشد الأكاديمي للخيارات المتاحة',
            'Consider retaking prior courses or consulting your academic advisor for available options'
        );
    }

    showNotification(getTranslation('تم حساب المعدل المطلوب - تم خصم 16 ساعة من مقررات الإنجليزي', 'Target GPA calculated - 16 English hours deducted'), 'success');
}

// حساب السيناريو المختلط
function calculateMixedScenario(currentPoints, adjustedHours, targetGPA) {
    const mixedGPA = (4.0 + 3.75) / 2; // 3.875

    if (mixedGPA <= targetGPA) return null;

    const requiredPoints = targetGPA * adjustedHours - currentPoints;
    const gpaDiff = mixedGPA - targetGPA;
    const requiredHours = Math.ceil(requiredPoints / gpaDiff);

    if (requiredHours <= 0 || requiredHours > 200) return null;

    const coursesNeeded = Math.ceil(requiredHours / 3);
    const aPlusCourses = Math.ceil(coursesNeeded / 2);
    const aCourses = coursesNeeded - aPlusCourses;

    return {
        aPlus: aPlusCourses,
        a: aCourses,
        totalHours: coursesNeeded * 3
    };
}
