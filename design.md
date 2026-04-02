# Design System — StudyFlow AI

## Overview

StudyFlow AI is a mobile-first study progress tracking app powered by Z.AI. The interface is inspired by Notion and Todoist, designed for **portrait orientation (9:16)** and **one-handed usage** on iOS and Android.

The app helps students:
- Organize school subjects and curricula
- Track daily study progress via natural language logs
- Receive AI-powered study recommendations
- Monitor analytics and completion rates
- Generate weekly motivational reports

---

## Screen List

### 1. **Onboarding / Setup Wizard** (First Launch Only)
   - **Step 1: Add Subjects** — Text input field to add multiple subjects (Philosophy, History, etc.)
   - **Step 2: Curriculum Upload** — Per-subject curriculum input (text, PDF, CSV, Excel, Google Docs)
- **Step 3: AI Analysis** — Loading state while Z.AI processes curricula
   - **Completion Screen** — Confirmation and entry to main dashboard

### 2. **Dashboard (Home Screen)**
   - Subject cards with progress bars
   - Completion percentage per subject
   - Quick stats: completed lessons, remaining lessons
   - Quick-add study log button (floating action button or prominent button)
   - Navigation to Analytics, Coach, and Settings

### 3. **Daily Study Log**
   - Large text input field for natural language study entries
   - Example prompts ("I studied the Freedom lesson in philosophy")
   - Submit button with loading state
   - Confirmation message after successful AI analysis

### 4. **Analytics Screen**
   - Overall curriculum progress bar
   - Weekly chart (lessons completed per week)
   - Subject breakdown with completion percentages
   - Study speed metrics (lessons/week)
   - Predicted completion date

### 5. **AI Study Coach**
   - Next recommended lesson based on study history
   - Daily study goal suggestions
   - Personalized tips and motivation
   - Study streak counter

### 6. **Weekly Report**
   - Summary of studied subjects
   - Completed lessons count
   - Progress gained (percentage)
   - Study consistency score
   - Motivational feedback from AI

### 7. **Settings**
   - Edit subjects
   - Re-upload curriculum
   - Dark/light mode toggle
   - Clear data / reset app

---

## Primary Content & Functionality

### Dashboard (Home)
| Element | Content | Functionality |
|---------|---------|---------------|
| **Header** | "StudyFlow" title + date | Display current date |
| **Subject Cards** | Subject name, progress bar (0-100%), completed/total lessons | Tap to view subject details |
| **Quick Stats** | Overall progress, total lessons, completion % | Informational |
| **Study Log Button** | "Add Study Log" or "What did you study?" | Navigate to Daily Study Log |
| **Bottom Navigation** | Home, Analytics, Coach, Settings | Tab navigation |

### Daily Study Log
| Element | Content | Functionality |
|---------|---------|---------------|
| **Header** | "What did you study today?" | Informational |
| **Text Input** | Multi-line text area | Accept natural language input |
| **Example Hints** | "I studied the Freedom lesson..." | Placeholder text |
| **Submit Button** | "Log Study" | Send to Z.AI for analysis |
| **Loading State** | Spinner + "Analyzing..." | Show during AI processing |
| **Success Message** | "Progress updated!" + details | Confirm analysis result |

### Analytics
| Element | Content | Functionality |
|---------|---------|---------------|
| **Overall Progress** | Large progress bar (0-100%) | Show curriculum completion |
| **Weekly Chart** | Bar chart (lessons/week) | Visualize study pace |
| **Subject Breakdown** | List of subjects with % completion | Show per-subject progress |
| **Study Speed** | "X lessons/week" | Calculate from history |
| **Completion Date** | "Estimated: MM/DD/YYYY" | Predict based on pace |

### AI Study Coach
| Element | Content | Functionality |
|---------|---------|---------------|
| **Next Lesson** | "Recommended: [Lesson Name]" | Suggest next study topic |
| **Daily Goal** | "Study for X minutes today" | Personalized recommendation |
| **Streak** | "🔥 X days" | Motivational counter |
| **Tips** | AI-generated study tips | Contextual advice |

### Weekly Report
| Element | Content | Functionality |
|---------|---------|---------------|
| **Summary** | Subjects studied this week | List view |
| **Lessons Completed** | "X lessons completed" | Numeric summary |
| **Progress Gained** | "+X% overall" | Weekly delta |
| **Consistency** | "X% consistent study days" | Engagement metric |
| **Motivational Message** | AI-generated feedback | Personalized encouragement |

---

## Key User Flows

### Flow 1: First-Time Setup
1. User opens app → Onboarding wizard starts
2. Step 1: Enter subjects (e.g., "Philosophy", "History", "Mathematics")
3. Step 2: Upload curriculum for each subject
4. Step 3: Z.AI analyzes curricula (loading screen)
5. Completion: Dashboard appears with all subjects and lessons

### Flow 2: Daily Study Log
1. User taps "Add Study Log" on dashboard
2. Types natural language entry (e.g., "I completed 50% of the Cold War lesson")
3. Taps "Log Study"
4. Z.AI detects subject and lesson, updates progress
5. Success message shows updated progress
6. Return to dashboard with updated progress bars

### Flow 3: View Analytics
1. User taps "Analytics" tab
2. Sees overall progress, weekly chart, subject breakdown
3. Can scroll to view study speed and completion date
4. Tap on subject card to drill down into lesson details

### Flow 4: Get Study Recommendations
1. User taps "Coach" tab
2. Sees next recommended lesson and daily goal
3. Can view study streak and tips
4. Tap "Start Studying" to navigate to study log

### Flow 5: View Weekly Report
1. User opens app on Sunday/end of week
2. Sees weekly report card on dashboard
3. Taps to view detailed breakdown
4. Reads motivational feedback

---

## Color Choices

### Brand Palette (StudyFlow AI)

| Token | Light Mode | Dark Mode | Usage |
|-------|-----------|----------|-------|
| **Primary** | `#0a7ea4` (Teal) | `#0a7ea4` (Teal) | Buttons, progress bars, accents |
| **Background** | `#ffffff` (White) | `#151718` (Dark Gray) | Screen background |
| **Surface** | `#f5f5f5` (Light Gray) | `#1e2022` (Darker Gray) | Cards, elevated surfaces |
| **Foreground** | `#11181C` (Dark Gray) | `#ECEDEE` (Light Gray) | Primary text |
| **Muted** | `#687076` (Gray) | `#9BA1A6` (Light Gray) | Secondary text, hints |
| **Border** | `#E5E7EB` (Light Border) | `#334155` (Dark Border) | Dividers, borders |
| **Success** | `#22C55E` (Green) | `#4ADE80` (Light Green) | Completion, success states |
| **Warning** | `#F59E0B` (Amber) | `#FBBF24` (Light Amber) | Alerts, warnings |
| **Error** | `#EF4444` (Red) | `#F87171` (Light Red) | Errors, deletions |

### Accent Colors (Additional)
- **Progress Bar (Active)**: Primary Teal (`#0a7ea4`)
- **Progress Bar (Inactive)**: Muted Gray (`#687076`)
- **Lesson Completed**: Success Green (`#22C55E`)
- **Lesson In Progress**: Primary Teal (`#0a7ea4`)
- **Lesson Not Started**: Muted Gray (`#687076`)

---

## Typography

| Element | Font | Size | Weight | Usage |
|---------|------|------|--------|-------|
| **Screen Title** | System | 28px | Bold (700) | Dashboard, Analytics headers |
| **Card Title** | System | 18px | Semibold (600) | Subject names, section headers |
| **Body Text** | System | 16px | Regular (400) | Primary content, descriptions |
| **Secondary Text** | System | 14px | Regular (400) | Hints, muted labels |
| **Small Text** | System | 12px | Regular (400) | Timestamps, metadata |
| **Button Text** | System | 16px | Semibold (600) | Action buttons |

---

## Component Patterns

### Subject Card
```
┌─────────────────────────────┐
│ Philosophy          30%      │
├─────────────────────────────┤
│ ████░░░░░░░░░░░░░░░░░░░░░░ │
│ 9 / 30 lessons completed    │
└─────────────────────────────┘
```

### Progress Bar
- Height: 8px
- Radius: 4px
- Active color: Primary Teal
- Inactive color: Muted Gray
- Animated fill on update

### Button Styles
- **Primary Button**: Teal background, white text, 12px radius, 16px padding
- **Secondary Button**: Light gray background, dark text, 12px radius, 16px padding
- **Floating Action Button**: Teal, circular, 56x56px, shadow

### Input Field
- Height: 48px
- Padding: 12px
- Border: 1px light gray
- Radius: 8px
- Focus state: Teal border, shadow

---

## Spacing & Layout

| Element | Value | Usage |
|---------|-------|-------|
| **Screen Padding** | 16px | All screens |
| **Card Spacing** | 12px | Between cards |
| **Section Spacing** | 24px | Between major sections |
| **Button Height** | 48px | Standard buttons |
| **Icon Size** | 24px | Tab icons, inline icons |
| **Tab Bar Height** | 56px | Bottom navigation |

---

## Interaction Patterns

### Press Feedback
- **Buttons**: Scale 0.97 + haptic feedback (Light)
- **Cards**: Opacity 0.7 on press
- **Icons**: Opacity 0.6 on press

### Loading States
- Spinner animation (rotating circle)
- "Loading..." or "Analyzing..." text
- Disable button during loading

### Success Feedback
- Checkmark icon + success color
- Toast message with confirmation
- Haptic feedback (Success)

### Error Handling
- Error message in red
- Retry button
- Haptic feedback (Error)

---

## Accessibility

- **Color Contrast**: All text meets WCAG AA standards (4.5:1 minimum)
- **Touch Targets**: Minimum 48x48px for buttons
- **Font Sizes**: Minimum 16px for body text
- **Dark Mode**: Full support with CSS variables
- **Screen Reader**: Semantic HTML + ARIA labels

---

## Responsive Breakpoints

- **Mobile Portrait**: 360px - 480px (primary)
- **Mobile Landscape**: 640px - 800px (secondary)
- **Tablet**: 800px+ (optional, not primary focus)

---

## Animation Guidelines

- **Transitions**: 200-300ms for UI changes
- **Loading**: Continuous spinner, no bounce
- **Success**: Fade in + scale (250ms)
- **Errors**: Shake animation (200ms)
- **Page Transitions**: Slide up (150ms)

---

## Dark Mode

- All colors use CSS variables (automatically switched)
- No `dark:` prefix needed in Tailwind
- Background extends behind status bar
- Icons and text adapt automatically

---

## Next Steps

1. Implement onboarding wizard (Step 1-3)
2. Build dashboard with subject cards and progress bars
3. Develop daily study log with Z.AI integration
4. Create analytics screen with charts
5. Build AI coach screen
6. Generate weekly reports
7. Add settings and data management
