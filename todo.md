# StudyFlow AI — Project TODO

## Phase 1: Setup & Infrastructure
- [x] Configure Z.AI API integration
- [x] Set up database schema (subjects, lessons, study logs, analytics)
- [x] Implement user authentication (optional, local-first approach)
- [x] Create API endpoints for AI analysis and data management

## Phase 2: Onboarding Wizard
- [x] Screen 1: Add Subjects (multi-input form)
- [x] Screen 2: Curriculum Upload (file picker + text input)
- [x] Screen 3: AI Analysis (loading state, Z.AI processing)
- [x] Completion Screen (confirmation + dashboard entry)
- [x] Store curriculum data in database

## Phase 3: Dashboard (Home Screen)
- [x] Display all subjects with progress bars
- [x] Show completion percentage per subject
- [x] Display completed/remaining lessons count
- [x] Implement quick-add study log button (FAB or prominent button)
- [x] Add bottom tab navigation (Home, Study Log, Analytics, Coach)
- [ ] Implement pull-to-refresh to update progress

## Phase 4: Daily Study Log
- [x] Create study log input screen
- [x] Implement natural language text input
- [x] Add example prompts/hints
- [x] Integrate Z.AI for subject/lesson detection
- [x] Update progress based on AI analysis
- [x] Show success confirmation message
- [x] Store study log in database

## Phase 5: Analytics Screen
- [x] Display overall curriculum progress bar
- [ ] Create weekly chart (lessons completed per week)
- [x] Show subject breakdown with completion percentages
- [x] Calculate and display study speed (lessons/week)
- [ ] Estimate and display predicted completion date
- [ ] Add drill-down into subject details

## Phase 6: AI Study Coach
- [x] Implement next lesson recommendation logic
- [x] Generate daily study goal suggestions
- [x] Display study streak counter
- [x] Add personalized study tips from Z.AI
- [x] Create "Start Studying" action to navigate to study log

## Phase 7: Weekly Report
- [x] Generate weekly report summary
- [x] Display studied subjects list
- [x] Show completed lessons count
- [x] Calculate progress gained (weekly delta)
- [x] Calculate study consistency percentage
- [x] Generate motivational feedback from Z.AI
- [x] Display report on dashboard or dedicated screen

## Phase 8: Settings & Data Management
- [ ] Create settings screen
- [ ] Implement edit subjects functionality
- [ ] Add curriculum re-upload option
- [ ] Implement dark/light mode toggle (already supported)
- [ ] Add clear data / reset app option
- [ ] Implement data export (optional)

## Phase 9: UI Polish & Refinement
- [x] Apply brand colors and typography
- [x] Implement press feedback (haptics, scale, opacity)
- [x] Add loading states and spinners
- [x] Implement error handling and retry logic
- [ ] Add success feedback animations
- [x] Ensure dark mode support throughout
- [ ] Test responsive layout on various screen sizes

## Phase 10: Testing & Delivery
- [ ] Unit tests for AI analysis logic
- [ ] Integration tests for data flow
- [ ] Manual testing on iOS and Android
- [ ] Test onboarding flow end-to-end
- [ ] Test study log submission and progress updates
- [ ] Verify analytics calculations
- [ ] Test weekly report generation
- [ ] Performance optimization
- [x] Create custom app logo and branding
- [ ] Create checkpoint and prepare for publication

## Known Issues & Bugs
(To be updated as development progresses)

## Notes
- Default to local AsyncStorage for data persistence (no cloud sync required)
- Use Z.AI for curriculum analysis and study recommendations
- Ensure all user flows are tested end-to-end before delivery
- Keep interface clean and inspired by Notion/Todoist
- Prioritize mobile portrait orientation (9:16) and one-handed usage
