import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { ScanGraphResponse, ScanResponse } from './types';

describe('CodeNadi Dashboard (Phase 4)', () => {
  it('requires ownership confirmation before scanning and renders 3 separate Pulse cards and FeatureMap', async () => {
    const scanPayload: ScanResponse = {
      scan_id: 7,
      project_id: 3,
      status: 'completed',
      repo_url: 'https://github.com/student/notes-app',
      live_url: 'https://notes-app.example.com',
      languages: ['TypeScript', 'SQL'],
      frameworks: ['React', 'Vite', 'Supabase'],
      is_supported: true,
      has_sql_migrations: true,
      pulse_verified: 1,
      pulse_traced: 1,
      pulse_viva: 0,
      evidence: [
        { name: 'React', file_path: 'package.json', line_number: 12, evidence_label: 'Found in code' },
      ],
      features: [
        {
          feature_id: 'feat_1',
          ui_label: 'Add Note',
          event_type: 'submit',
          component_name: 'App',
          file_path: 'src/App.tsx',
          line_number: 42,
          evidence_label: 'Verified (tested)',
          description: "Submitting 'Add Note' in App (src/App.tsx:42) -> performs insert on 'notes' (src/App.tsx:28).",
          functions_called: [{ name: 'App.handleAddNote', file_path: 'src/App.tsx', line_number: 24 }],
          api_routes: [],
          tables_touched: [{ table: 'notes', operation: 'insert', file_path: 'src/App.tsx', line_number: 28 }],
          auth_actions: [],
        },
        {
          feature_id: 'feat_2',
          ui_label: 'Delete Note',
          event_type: 'click',
          component_name: 'App',
          file_path: 'src/App.tsx',
          line_number: 58,
          evidence_label: 'Found in code',
          description: "Clicking 'Delete Note' in App (src/App.tsx:58) -> performs delete on 'notes' (src/App.tsx:35).",
          functions_called: [],
          api_routes: [],
          tables_touched: [{ table: 'notes', operation: 'delete', file_path: 'src/App.tsx', line_number: 35 }],
          auth_actions: [],
        },
        {
          feature_id: 'feat_3',
          ui_label: 'Sync Backup',
          event_type: 'click',
          component_name: 'App',
          file_path: 'src/App.tsx',
          line_number: 66,
          evidence_label: 'Guess',
          description: "Clicking 'Sync Backup' in App (src/App.tsx:66) -> [Guess: no table/API reached].",
          functions_called: [],
          api_routes: [],
          tables_touched: [],
          auth_actions: [],
          unresolved_reason: 'Handler does not reach any Supabase table or API route.',
        },
      ],
      unresolved_guesses: [
        {
          feature_id: 'feat_3',
          ui_label: 'Sync Backup',
          event_type: 'click',
          component_name: 'App',
          file_path: 'src/App.tsx',
          line_number: 66,
          evidence_label: 'Guess',
          description: "Clicking 'Sync Backup' in App (src/App.tsx:66) -> [Guess: no table/API reached].",
          functions_called: [],
          api_routes: [],
          tables_touched: [],
          auth_actions: [],
          unresolved_reason: 'Handler does not reach any Supabase table or API route.',
        },
      ],
    };

    const graphPayload: ScanGraphResponse = {
      scan_id: 7,
      pulse_traced: 1,
      nodes: [
        { node_key: 'table:notes', node_type: 'table', label: 'notes', file_path: 'src/App.tsx', line_number: 28, evidence_label: 'Found in code' },
      ],
      edges: [],
      features: scanPayload.features,
      unresolved_guesses: scanPayload.unresolved_guesses,
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/scans' && (!init || init.method !== 'POST')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url === '/api/scans' && init?.method === 'POST') {
        return new Response(JSON.stringify(scanPayload), { status: 200 });
      }
      if (url === '/api/auth/me') {
        return new Response(JSON.stringify({ user: null, auth_required: false }), { status: 200 });
      }
      if (url === '/api/scans/7/explain') {
        return new Response(JSON.stringify({ scan_id: 7, llm_used: false, explanations: [] }), { status: 200 });
      }
      if (url === '/api/scans/7/graph') {
        return new Response(JSON.stringify(graphPayload), { status: 200 });
      }
      if (url === '/api/scans/7/findings') {
        return new Response(
          JSON.stringify({
            scan_id: 7,
            findings: [
              {
                id: 1,
                finding_type: 'missing_rls',
                severity: 'high',
                file_path: 'supabase/migrations/001.sql',
                line_number: 10,
                evidence_label: 'Found in code',
                masked_preview: 'audit_logs',
                fix_prompt: 'ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;',
                description: "Table 'audit_logs' does not enable Row Level Security.",
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/scans/7/viva/start') {
        return new Response(
          JSON.stringify({
            session_id: 11,
            scan_id: 7,
            questions: [
              {
                question_id: 'q_feat_1_table',
                feature_id: 'feat_1',
                feature_label: 'Add Note',
                question_type: 'mcq',
                prompt: "Which Supabase table does 'Add Note' insert into?",
                options: ['notes', 'audit_logs'],
                evidence_ref: 'src/App.tsx:28',
                hint: 'Check line 28',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/scans/7/viva/submit') {
        return new Response(
          JSON.stringify({
            session_id: 11,
            scan_id: 7,
            pulse_viva: 1,
            score_correct: 1,
            score_total: 1,
            per_feature_scores: [
              {
                feature_id: 'feat_1',
                feature_label: 'Add Note',
                correct: 1,
                asked: 1,
                understanding_score: 1.0,
              },
            ],
            graded_answers: [
              {
                question_id: 'q_feat_1_table',
                feature_id: 'feat_1',
                feature_label: 'Add Note',
                question_type: 'mcq',
                user_answer: 'notes',
                is_correct: true,
                grading_label: 'Exact match',
                feedback: 'Correct!',
                correct_answer: 'notes',
                evidence_ref: 'src/App.tsx:28',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    const scanBtn = screen.getByRole('button', { name: /Scan Project/i });
    expect(scanBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Public GitHub Repository URL/i), {
      target: { value: 'https://github.com/student/notes-app' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /I confirm I own this project/i }));
    expect(scanBtn).toBeEnabled();

    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByTestId('pulse-verified')).toHaveTextContent('1');
      expect(screen.getByTestId('pulse-traced')).toHaveTextContent('1');
      expect(screen.getByTestId('pulse-viva')).toHaveTextContent('0');
    });

    // Overview tab is shown first in Scans
    expect(screen.getByText(/What This Project Uses & Why/i)).toBeInTheDocument();

    // Switch to Summary & Pitch tab
    fireEvent.click(screen.getByRole('tab', { name: /Summary & Pitch/i }));
    expect(screen.getByText(/What This Project Does/i)).toBeInTheDocument();
    expect(screen.getByText(/Structured Pitch & Demo Script/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy Full Pitch/i })).toBeInTheDocument();

    // Switch to Feature Map tab
    fireEvent.click(screen.getByRole('tab', { name: /Feature Map/i }));
    expect(screen.getByTestId('feature-feat_1')).toHaveTextContent('Verified (tested)');
    expect(screen.getByTestId('feature-feat_1')).toHaveTextContent('src/App.tsx:42');
    expect(screen.getByText(/Unresolved Handlers \(1 labelled Guess\)/i)).toBeInTheDocument();

    // Switch to Live Tests tab
    fireEvent.click(screen.getByRole('tab', { name: /Live Tests/i }));
    expect(screen.getAllByText('not tested by design').length).toBeGreaterThanOrEqual(2);

    // Switch to Security & Rescan tab
    fireEvent.click(screen.getByRole('tab', { name: /Security & Rescan/i }));
    await waitFor(() => {
      expect(screen.getByText(/ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;/i)).toBeInTheDocument();
    });

    // Global Search works
    const searchInput = screen.getByLabelText(/Global search/i);
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: 'Settings' } });
    expect(screen.getByRole('listbox')).toHaveTextContent('Settings & Privacy');

    // Privacy panel toggle from sidebar footer
    fireEvent.click(screen.getByRole('button', { name: /Privacy Policy/i }));
    expect(screen.getByTestId('privacy-panel')).toBeInTheDocument();

    // Switch to Quizzes sidebar item & submit
    fireEvent.click(screen.getByRole('button', { name: /Quizzes/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start Viva Quiz/i }));
    await waitFor(() => {
      expect(screen.getByText(/Which Supabase table does 'Add Note' insert into\?/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('radio', { name: 'notes' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit Viva Answers/i }));
    await waitFor(() => {
      expect(screen.getByTestId('pulse-viva')).toHaveTextContent('1');
      expect(screen.getByText(/Exact match/i)).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });
});
