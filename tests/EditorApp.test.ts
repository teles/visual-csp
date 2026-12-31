import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EditorApp } from '../src/ui/EditorApp';
import type {
  ICspParser,
  ICspGenerator,
  ICspEvaluator,
  IUrlStateManager,
  IClipboardService,
  IChipColorizer,
  ICspValidator,
  ICspTemplateService,
  ICspReportExporter,
  ICspExporter,
  ICspQuiz,
  ICspUrlMatcher,
  CspDirectives,
  CspTemplate,
  EditorState,
  EvaluationFinding,
  ChipColor,
  ValidationResult,
  UrlMatchResult,
} from '../src/core/types';
import type { ICspClipperService } from '../src/services/CspClipperService';

// --- Mock implementations ---
function createMockParser(): ICspParser {
  return {
    parse: vi.fn((raw: string): CspDirectives => {
      if (!raw) return {};
      const result: CspDirectives = {};
      raw.split(';').filter(Boolean).forEach((part) => {
        const tokens = part.trim().split(/\s+/);
        if (tokens.length > 0) {
          result[tokens[0]] = tokens.slice(1);
        }
      });
      return result;
    }),
    diagnose: vi.fn((): string[] => []),
  };
}

function createMockGenerator(): ICspGenerator {
  return {
    generate: vi.fn((directives: CspDirectives): string => {
      const entries = Object.entries(directives);
      if (entries.length === 0) return '';
      return entries.map(([k, v]) => (v.length > 0 ? `${k} ${v.join(' ')}` : k)).join('; ') + ';';
    }),
  };
}

function createMockEvaluator(): ICspEvaluator {
  return {
    evaluate: vi.fn((): EvaluationFinding[] => []),
  };
}

function createMockUrlState(): IUrlStateManager {
  return {
    save: vi.fn(),
    load: vi.fn((): EditorState | null => null),
  };
}

function createMockClipboard(): IClipboardService {
  return {
    copyText: vi.fn(async (): Promise<boolean> => true),
  };
}

function createMockColorizer(): IChipColorizer {
  return {
    getColor: vi.fn((): ChipColor => ({
      classes: 'bg-blue-100 text-blue-800 border-blue-200',
      category: 'domain',
    })),
  };
}

function createMockValidator(): ICspValidator {
  return {
    validateDirective: vi.fn((): ValidationResult => ({ valid: true })),
    validateValue: vi.fn((): ValidationResult => ({ valid: true })),
  };
}

function createMockTemplateService(): ICspTemplateService {
  const mockTemplates: CspTemplate[] = [
    {
      id: 'test',
      name: 'Test Template',
      description: 'A test template',
      policy: { 'default-src': ["'self'"] },
    },
  ];
  return {
    getTemplates: vi.fn(() => mockTemplates),
    getTemplateById: vi.fn((id: string) => mockTemplates.find(t => t.id === id)),
    applyTemplate: vi.fn((id: string) => {
      const template = mockTemplates.find(t => t.id === id);
      return template ? JSON.parse(JSON.stringify(template.policy)) : null;
    }),
  };
}

function createMockReportExporter(): ICspReportExporter {
  return {
    exportAsMarkdown: vi.fn(() => '# CSP Report'),
    exportAsJson: vi.fn(() => '{}'),
    downloadMarkdown: vi.fn(),
    downloadJson: vi.fn(),
  };
}

function createMockCspExporter(): ICspExporter {
  return {
    exportAsHtml: vi.fn((csp: string) => `<meta http-equiv="Content-Security-Policy" content="${csp}">`),
    exportAsNginx: vi.fn((csp: string) => `add_header Content-Security-Policy "${csp}" always;`),
    exportAsApache: vi.fn((csp: string) => `Header set Content-Security-Policy "${csp}"`),
    exportAsCloudflare: vi.fn((csp: string) => `/*\n  Content-Security-Policy: ${csp}`),
    exportAsExpress: vi.fn((csp: string) => `app.use((req, res, next) => {\n  res.setHeader("Content-Security-Policy", "${csp}");\n  next();\n});`),
    export: vi.fn((csp: string) => csp),
    downloadAsExpress: vi.fn(),
    downloadAsCloudflare: vi.fn(),
    downloadAsNginx: vi.fn(),
    downloadAsApache: vi.fn(),
    downloadAsHtml: vi.fn(),
  };
}

function createMockUrlMatcher(): ICspUrlMatcher {
  return {
    match: vi.fn((_directives, url: string, type): UrlMatchResult => ({
      allowed: true,
      testedUrl: url,
      resourceType: type,
      effectiveDirective: 'script-src-elem',
      appliedDirective: 'script-src',
      matchedSource: "'self'",
      reason: "Allowed by script-src: matches 'self'.",
      notes: [],
    })),
  };
}

function createMockQuiz(): ICspQuiz {
  return {
    getQuestions: vi.fn(() => [
      {
        id: 'appType',
        type: 'single' as const,
        question: 'What type of application?',
        options: [
          { value: 'static', label: 'Static', description: 'Static site' },
          { value: 'spa', label: 'SPA', description: 'Single page app' },
        ],
      },
      {
        id: 'cdnScripts',
        type: 'multi' as const,
        question: 'External scripts?',
        hint: 'Select all that apply.',
        options: [
          { value: 'jsdelivr', label: 'jsDelivr', description: 'CDN' },
        ],
      },
    ]),
    generatePolicy: vi.fn(() => ({ 'default-src': ["'self'"], 'script-src': ["'self'"] })),
  };
}

describe('EditorApp', () => {
  let mockParser: ICspParser;
  let mockGenerator: ICspGenerator;
  let mockEvaluator: ICspEvaluator;
  let mockUrlState: IUrlStateManager;
  let mockClipboard: IClipboardService;
  let mockColorizer: IChipColorizer;
  let mockValidator: ICspValidator;
  let mockTemplateService: ICspTemplateService;
  let mockReportExporter: ICspReportExporter;
  let mockCspExporter: ICspExporter;
  let mockQuiz: ICspQuiz;
  let mockCspClipper: ICspClipperService;
  let mockUrlMatcher: ICspUrlMatcher;
  let app: EditorApp;

  beforeEach(() => {
    mockParser = createMockParser();
    mockGenerator = createMockGenerator();
    mockEvaluator = createMockEvaluator();
    mockUrlState = createMockUrlState();
    mockClipboard = createMockClipboard();
    mockColorizer = createMockColorizer();
    mockValidator = createMockValidator();
    mockTemplateService = createMockTemplateService();
    mockReportExporter = createMockReportExporter();
    mockCspExporter = createMockCspExporter();
    mockQuiz = createMockQuiz();
    mockCspClipper = { fetchCsp: vi.fn() };
    mockUrlMatcher = createMockUrlMatcher();
    app = new EditorApp(mockParser, mockGenerator, mockEvaluator, mockUrlState, mockClipboard, mockColorizer, mockValidator, mockTemplateService, mockReportExporter, mockCspExporter, mockQuiz, mockCspClipper, mockUrlMatcher);

    // Mock matchMedia for dark mode tests
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('should create Alpine data object with required properties', () => {
    const data = app.createAlpineData();
    expect(data).toHaveProperty('rawCsp');
    expect(data).toHaveProperty('directives');
    expect(data).toHaveProperty('newDirectiveName');
    expect(data).toHaveProperty('copyText');
    expect(data).toHaveProperty('shareText');
    expect(data).toHaveProperty('projectName');
    expect(data).toHaveProperty('projectUrl');
    expect(data).toHaveProperty('findings');
  });

  it('should initialize with default values', () => {
    const data = app.createAlpineData();
    expect(data.rawCsp).toBe('');
    expect(data.directives).toEqual({});
    expect(data.projectName).toBe('');
    expect(data.projectUrl).toBe('');
    expect(data.findings).toEqual([]);
    expect(data.copyText).toBe('Copy CSP Text');
    expect(data.shareText).toBe('Copy Shareable Link');
    expect(data.darkMode).toBe(false);
  });

  it('should load state from URL on init', () => {
    const savedState: EditorState = {
      directives: {},
      projectName: 'Test Project',
      projectUrl: 'https://test.com',
      rawCsp: "default-src 'self'",
    };
    vi.mocked(mockUrlState.load).mockReturnValue(savedState);

    const data = app.createAlpineData();
    data.init();

    expect(mockUrlState.load).toHaveBeenCalled();
    expect(data.projectName).toBe('Test Project');
    expect(data.projectUrl).toBe('https://test.com');
  });

  it('should parse CSP via the parser', () => {
    const data = app.createAlpineData();
    data.rawCsp = "default-src 'self'; script-src https://cdn.com";
    data.parseCsp();

    expect(mockParser.parse).toHaveBeenCalledWith("default-src 'self'; script-src https://cdn.com");
    expect(Object.keys(data.directives).length).toBeGreaterThan(0);
  });

  it('should generate CSP via the generator', () => {
    const data = app.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    data.generateCsp();

    expect(mockGenerator.generate).toHaveBeenCalledWith({ 'default-src': ["'self'"] });
  });

  it('should add a new directive', () => {
    const data = app.createAlpineData();
    data.newDirectiveName = 'img-src';
    data.addDirective();

    expect(data.directives['img-src']).toEqual([]);
    expect(data.newDirectiveName).toBe('');
  });

  it('should not add duplicate directives', () => {
    const data = app.createAlpineData();
    data.directives = { 'img-src': ["'self'"] };
    data.newDirectiveName = 'img-src';
    data.addDirective();

    expect(data.directives['img-src']).toEqual(["'self'"]);
  });

  it('should remove a directive', () => {
    const data = app.createAlpineData();
    data.directives = {
      'default-src': ["'self'"],
      'script-src': ['https://cdn.com'],
    };
    data.removeDirective('script-src');

    expect(data.directives['script-src']).toBeUndefined();
    expect(data.directives['default-src']).toBeDefined();
  });

  it('should add a value to a directive', () => {
    const data = app.createAlpineData();
    data.directives = { 'script-src': ["'self'"] };

    const mockEvent = {
      preventDefault: vi.fn(),
      target: { value: 'https://cdn.com' },
    } as unknown as KeyboardEvent;

    data.addValue('script-src', mockEvent);

    expect(data.directives['script-src']).toContain('https://cdn.com');
    expect((mockEvent.target as HTMLInputElement).value).toBe('');
  });

  it('should auto-quote known CSP keywords', () => {
    const data = app.createAlpineData();
    data.directives = { 'script-src': [] };

    const mockEvent = {
      preventDefault: vi.fn(),
      target: { value: 'self' },
    } as unknown as KeyboardEvent;

    data.addValue('script-src', mockEvent);
    expect(data.directives['script-src']).toContain("'self'");
  });

  it('should not add duplicate values', () => {
    const data = app.createAlpineData();
    data.directives = { 'script-src': ["'self'"] };

    const mockEvent = {
      preventDefault: vi.fn(),
      target: { value: "'self'" },
    } as unknown as KeyboardEvent;

    data.addValue('script-src', mockEvent);
    expect(data.directives['script-src']).toEqual(["'self'"]);
  });

  it('should remove a value from a directive', () => {
    const data = app.createAlpineData();
    data.directives = { 'script-src': ["'self'", 'https://cdn.com', 'https://api.com'] };

    data.removeValue('script-src', 1);
    expect(data.directives['script-src']).toEqual(["'self'", 'https://api.com']);
  });

  it('should reset the editor', () => {
    const data = app.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    data.projectName = 'Test';
    data.projectUrl = 'https://test.com';
    data.rawCsp = "default-src 'self'";

    data.resetEditor();

    expect(data.directives).toEqual({});
    expect(data.rawCsp).toBe('');
    expect(data.projectName).toBe('');
    expect(data.projectUrl).toBe('');
    expect(data.findings).toEqual([]);
  });

  it('should get chip color via colorizer', () => {
    const data = app.createAlpineData();
    data.getChipColor("'self'");
    expect(mockColorizer.getColor).toHaveBeenCalledWith("'self'");
  });

  it('should copy CSP to clipboard', async () => {
    const data = app.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    await data.copyToClipboard();
    expect(mockClipboard.copyText).toHaveBeenCalled();
  });

  it('should save state to URL on update', () => {
    const data = app.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    data.projectName = 'Test';
    data.updateUrl();

    expect(mockUrlState.save).toHaveBeenCalledWith({
      directives: { 'default-src': ["'self'"] },
      projectName: 'Test',
      projectUrl: '',
      rawCsp: '',
    });
  });

  it('should return correct severity colors', () => {
    const data = app.createAlpineData();

    expect(data.getSeverityColor({ severityLabel: 'High' } as EvaluationFinding)).toContain('red');
    expect(data.getSeverityColor({ severityLabel: 'Medium' } as EvaluationFinding)).toContain('orange');
    expect(data.getSeverityColor({ severityLabel: 'Info' } as EvaluationFinding)).toContain('blue');
    expect(data.getSeverityColor({ severityLabel: 'Syntax' } as EvaluationFinding)).toContain('yellow');
  });

  it('should toggle dark mode', () => {
    const data = app.createAlpineData();
    expect(data.darkMode).toBe(false);

    data.toggleDarkMode();
    expect(data.darkMode).toBe(true);
    expect(localStorage.getItem('darkMode')).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    data.toggleDarkMode();
    expect(data.darkMode).toBe(false);
    expect(localStorage.getItem('darkMode')).toBe('false');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('should load dark mode preference from localStorage on init', () => {
    localStorage.setItem('darkMode', 'true');
    const data = app.createAlpineData();
    data.init();
    expect(data.darkMode).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    localStorage.removeItem('darkMode');
    document.documentElement.classList.remove('dark');
  });

  it('should toggle collapse state for directive', () => {
    const data = app.createAlpineData();
    data.directives = { 'script-src': ["'self'"] };

    expect(data.isCollapsed('script-src')).toBe(false);

    data.toggleCollapse('script-src');
    expect(data.isCollapsed('script-src')).toBe(true);

    data.toggleCollapse('script-src');
    expect(data.isCollapsed('script-src')).toBe(false);
  });

  it('should return false for non-existent directive collapse state', () => {
    const data = app.createAlpineData();
    expect(data.isCollapsed('non-existent')).toBe(false);
  });

  it('should clean collapse state when directive is removed', () => {
    const data = app.createAlpineData();
    data.directives = { 'script-src': ["'self'"] };
    data.toggleCollapse('script-src');
    expect(data.isCollapsed('script-src')).toBe(true);

    data.removeDirective('script-src');
    expect(data.directives['script-src']).toBeUndefined();
    expect(data.isCollapsed('script-src')).toBe(false);
  });

  it('should load templates from template service', () => {
    const data = app.createAlpineData();
    expect(data.templates).toBeDefined();
    expect(data.templates.length).toBeGreaterThan(0);
    expect(data.templates[0]).toHaveProperty('id');
    expect(data.templates[0]).toHaveProperty('name');
    expect(data.templates[0]).toHaveProperty('description');
  });

  it('should apply template to directives', () => {
    const data = app.createAlpineData();
    expect(Object.keys(data.directives).length).toBe(0);

    data.applyTemplate('test');
    
    expect(Object.keys(data.directives).length).toBeGreaterThan(0);
    expect(data.directives['default-src']).toEqual(["'self'"]);
    expect(data.showTemplates).toBe(false);
  });

  it('should clear rawCsp when applying template', () => {
    const data = app.createAlpineData();
    data.rawCsp = 'some csp';
    
    data.applyTemplate('test');
    
    expect(data.rawCsp).toBe('');
  });

  it('should calculate CSP length correctly', () => {
    const data = app.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    
    const length = data.getCspLength();
    const generatedCsp = data.generateCsp();
    
    expect(length).toBe(generatedCsp.length);
    expect(length).toBeGreaterThan(0);
  });

  it('should return green color for short CSP (< 2048 chars)', () => {
    const data = app.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    
    const color = data.getCspLengthColor();
    
    expect(color).toBe('text-emerald-400');
  });

  it('should return yellow color for medium CSP (2048-4096 chars)', () => {
    const data = app.createAlpineData();
    // Mock generator to return a string with 3000 characters
    vi.mocked(mockGenerator.generate).mockReturnValue('x'.repeat(3000));
    
    const color = data.getCspLengthColor();
    
    expect(color).toBe('text-amber-400');
  });

  it('should return red color for long CSP (> 4096 chars)', () => {
    const data = app.createAlpineData();
    // Mock generator to return a string with 5000 characters
    vi.mocked(mockGenerator.generate).mockReturnValue('x'.repeat(5000));
    
    const color = data.getCspLengthColor();
    
    expect(color).toBe('text-red-400');
  });

  it('should have toast state properties initialized', () => {
    const data = app.createAlpineData();
    
    expect(data.showToast).toBe(false);
    expect(data.toastMessage).toBe('');
    expect(data.toastIcon).toBe('success');
  });

  it('should display toast with message and icon', () => {
    vi.useFakeTimers();
    const data = app.createAlpineData();
    
    data.displayToast('Test message', 'success');
    
    expect(data.showToast).toBe(true);
    expect(data.toastMessage).toBe('Test message');
    expect(data.toastIcon).toBe('success');
    
    vi.advanceTimersByTime(3000);
    
    expect(data.showToast).toBe(false);
    vi.useRealTimers();
  });

  it('should display toast with default success icon', () => {
    vi.useFakeTimers();
    const data = app.createAlpineData();
    
    data.displayToast('Default icon test');
    
    expect(data.showToast).toBe(true);
    expect(data.toastMessage).toBe('Default icon test');
    expect(data.toastIcon).toBe('success');
    
    vi.advanceTimersByTime(3000);
    expect(data.showToast).toBe(false);
    vi.useRealTimers();
  });

  it('should display error toast', () => {
    vi.useFakeTimers();
    const data = app.createAlpineData();
    
    data.displayToast('Error message', 'error');
    
    expect(data.showToast).toBe(true);
    expect(data.toastMessage).toBe('Error message');
    expect(data.toastIcon).toBe('error');
    
    vi.advanceTimersByTime(3000);
    expect(data.showToast).toBe(false);
    vi.useRealTimers();
  });

  it('should display info toast', () => {
    vi.useFakeTimers();
    const data = app.createAlpineData();
    
    data.displayToast('Info message', 'info');
    
    expect(data.showToast).toBe(true);
    expect(data.toastMessage).toBe('Info message');
    expect(data.toastIcon).toBe('info');
    
    vi.advanceTimersByTime(3000);
    expect(data.showToast).toBe(false);
    vi.useRealTimers();
  });

  it('should display toast when copying CSP to clipboard', async () => {
    const data = app.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    
    const displayToastSpy = vi.spyOn(data, 'displayToast');
    
    await data.copyToClipboard();
    
    expect(mockClipboard.copyText).toHaveBeenCalled();
    expect(displayToastSpy).toHaveBeenCalledWith('Policy copied to clipboard!', 'success');
  });

  it('should not display toast when copying fails', async () => {
    const failClipboard = createMockClipboard();
    vi.mocked(failClipboard.copyText).mockResolvedValue(false);
    
    const failApp = new EditorApp(
      mockParser,
      mockGenerator,
      mockEvaluator,
      mockUrlState,
      failClipboard,
      mockColorizer,
      mockValidator,
      mockTemplateService,
      mockReportExporter,
      mockCspExporter,
      mockQuiz,
      mockCspClipper,
      mockUrlMatcher
    );
    const data = failApp.createAlpineData();
    data.directives = { 'default-src': ["'self'"] };
    
    const displayToastSpy = vi.spyOn(data, 'displayToast');
    
    await data.copyToClipboard();
    
    expect(failClipboard.copyText).toHaveBeenCalled();
    expect(displayToastSpy).not.toHaveBeenCalled();
  });

  it('should display toast when copying share link', async () => {
    const data = app.createAlpineData();
    
    const displayToastSpy = vi.spyOn(data, 'displayToast');
    
    await data.copyShareLink();
    
    expect(mockClipboard.copyText).toHaveBeenCalledWith(window.location.href);
    expect(displayToastSpy).toHaveBeenCalledWith('Link copied to clipboard!', 'success');
  });

  it('should not display toast when copying share link fails', async () => {
    const failClipboard = createMockClipboard();
    vi.mocked(failClipboard.copyText).mockResolvedValue(false);
    
    const failApp = new EditorApp(
      mockParser,
      mockGenerator,
      mockEvaluator,
      mockUrlState,
      failClipboard,
      mockColorizer,
      mockValidator,
      mockTemplateService,
      mockReportExporter,
      mockCspExporter,
      mockQuiz,
      mockCspClipper,
      mockUrlMatcher
    );
    const data = failApp.createAlpineData();
    
    const displayToastSpy = vi.spyOn(data, 'displayToast');
    
    await data.copyShareLink();
    
    expect(failClipboard.copyText).toHaveBeenCalled();
    expect(displayToastSpy).not.toHaveBeenCalled();
  });

  it('should fetch CSP from URL and parse it', async () => {
    const mockCsp = "default-src 'self'; script-src 'none'";
    vi.mocked(mockCspClipper.fetchCsp).mockResolvedValue({
      url: 'https://example.com',
      csp: mockCsp,
      title: 'Example Site',
    });

    const data = app.createAlpineData();
    data.fetchUrl = 'https://example.com';
    await data.fetchFromUrl();

    expect(mockCspClipper.fetchCsp).toHaveBeenCalledWith('https://example.com');
    expect(data.rawCsp).toBe(mockCsp);
    expect(data.projectName).toBe('Example Site');
    expect(data.projectUrl).toBe('https://example.com');
    expect(data.fetchLoading).toBe(false);
    expect(data.fetchError).toBe('');
  });

  it('should not override projectName when title is null', async () => {
    const mockCsp = "default-src 'self'";
    vi.mocked(mockCspClipper.fetchCsp).mockResolvedValue({
      url: 'https://example.com',
      csp: mockCsp,
      title: null,
    });

    const data = app.createAlpineData();
    data.fetchUrl = 'https://example.com';
    data.projectName = 'My existing project';
    await data.fetchFromUrl();

    expect(data.projectName).toBe('My existing project');
    expect(data.projectUrl).toBe('https://example.com');
  });

  it('should show error when no CSP header found', async () => {
    vi.mocked(mockCspClipper.fetchCsp).mockResolvedValue({
      url: 'https://example.com',
      csp: null,
      title: null,
      message: 'No CSP header found',
    });

    const data = app.createAlpineData();
    data.fetchUrl = 'https://example.com';
    await data.fetchFromUrl();

    expect(data.fetchError).toBe('No CSP header found on this URL.');
    expect(data.fetchLoading).toBe(false);
  });

  it('should show error when fetch fails', async () => {
    vi.mocked(mockCspClipper.fetchCsp).mockRejectedValue(new Error('Network error'));

    const data = app.createAlpineData();
    data.fetchUrl = 'https://example.com';
    await data.fetchFromUrl();

    expect(data.fetchError).toBe('Network error');
    expect(data.fetchLoading).toBe(false);
  });

  it('should not fetch when URL is empty', async () => {
    const data = app.createAlpineData();
    data.fetchUrl = '  ';
    await data.fetchFromUrl();

    expect(mockCspClipper.fetchCsp).not.toHaveBeenCalled();
  });

  describe('URL tester', () => {
    it('tests the URL against the current directives and page URL', () => {
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.projectUrl = 'https://example.com';
      data.urlTestInput = '/app.js';
      data.urlTestType = 'script';

      data.testUrl();

      expect(mockUrlMatcher.match).toHaveBeenCalledWith(
        { 'script-src': ["'self'"] },
        '/app.js',
        'script',
        'https://example.com'
      );
      expect(data.urlTestResult?.allowed).toBe(true);
      expect(data.urlTestError).toBe('');
    });

    it('shows the matcher error and clears the previous result', () => {
      const data = app.createAlpineData();
      data.urlTestInput = 'https://cdn.com/a.js';
      data.testUrl();
      expect(data.urlTestResult).not.toBeNull();

      vi.mocked(mockUrlMatcher.match).mockImplementation(() => {
        throw new Error('"x" is not a valid URL.');
      });
      data.urlTestInput = 'x';
      data.testUrl();

      expect(data.urlTestResult).toBeNull();
      expect(data.urlTestError).toBe('"x" is not a valid URL.');
    });

    it('re-runs a shown test when the policy changes', () => {
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.urlTestInput = 'https://cdn.com/a.js';
      data.testUrl();
      vi.mocked(mockUrlMatcher.match).mockClear();

      data.directives['script-src'].push('https://cdn.com');
      data.updateUrl();

      expect(mockUrlMatcher.match).toHaveBeenCalledTimes(1);
    });

    it('does not run a test on policy changes before the user tests a URL', () => {
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.updateUrl();

      expect(mockUrlMatcher.match).not.toHaveBeenCalled();
    });

    it('clears the result on reset', () => {
      const data = app.createAlpineData();
      data.urlTestInput = 'https://cdn.com/a.js';
      data.testUrl();

      data.resetEditor();

      expect(data.urlTestResult).toBeNull();
    });
  });

  describe('parser diagnostics', () => {
    it('includes parser warnings in the raw CSP warning', () => {
      vi.mocked(mockParser.diagnose).mockReturnValue([
        'Directive "script-src" appears more than once; browsers ignore every occurrence after the first.',
      ]);
      const data = app.createAlpineData();
      data.rawCsp = "script-src 'self'; script-src *";

      data.parseCsp();

      expect(data.rawCspWarning).toContain('Found 1 issue(s)');
      expect(data.rawCspWarning).toContain('appears more than once');
    });
  });

  describe('fetched policies', () => {
    it('loads the first enforced policy when the site sends several', async () => {
      vi.mocked(mockCspClipper.fetchCsp).mockResolvedValue({
        url: 'https://example.com',
        csp: "default-src 'self'",
        title: null,
        policies: [
          { policy: "default-src 'none'", reportOnly: true },
          { policy: "default-src 'self'", reportOnly: false },
          { policy: 'img-src *', reportOnly: false },
        ],
      });
      const data = app.createAlpineData();
      data.fetchUrl = 'https://example.com';

      await data.fetchFromUrl();

      expect(data.fetchedPolicies).toHaveLength(3);
      expect(data.activePolicyIndex).toBe(1);
      expect(data.rawCsp).toBe("default-src 'self'");
      expect(data.isActivePolicyReportOnly()).toBe(false);
    });

    it('flags a report-only policy when that is all the site sends', async () => {
      vi.mocked(mockCspClipper.fetchCsp).mockResolvedValue({
        url: 'https://example.com',
        csp: "default-src 'self'",
        title: null,
        reportOnly: true,
        policies: [{ policy: "default-src 'self'", reportOnly: true }],
      });
      const data = app.createAlpineData();
      data.fetchUrl = 'https://example.com';

      await data.fetchFromUrl();

      expect(data.activePolicyIndex).toBe(0);
      expect(data.isActivePolicyReportOnly()).toBe(true);
    });

    it('supports responses from older clipper versions', async () => {
      vi.mocked(mockCspClipper.fetchCsp).mockResolvedValue({
        url: 'https://example.com',
        csp: "default-src 'self'",
        title: null,
      });
      const data = app.createAlpineData();
      data.fetchUrl = 'https://example.com';

      await data.fetchFromUrl();

      expect(data.fetchedPolicies).toEqual([{ policy: "default-src 'self'", reportOnly: false }]);
      expect(data.isActivePolicyReportOnly()).toBe(false);
    });

    it('switches between fetched policies', () => {
      const data = app.createAlpineData();
      data.fetchedPolicies = [
        { policy: "default-src 'self'", reportOnly: false },
        { policy: "script-src 'none'", reportOnly: true },
      ];

      data.loadFetchedPolicy(1);

      expect(data.activePolicyIndex).toBe(1);
      expect(data.rawCsp).toBe("script-src 'none'");
      expect(data.directives).toEqual({ 'script-src': ["'none'"] });
      expect(data.isActivePolicyReportOnly()).toBe(true);
      expect(data.getFetchedPolicyLabel(1)).toBe('Policy 2 (report-only)');
      expect(data.getFetchedPolicyLabel(0)).toBe('Policy 1 (enforced)');
    });

    it('ignores an out-of-range policy index', () => {
      const data = app.createAlpineData();
      data.fetchedPolicies = [{ policy: "default-src 'self'", reportOnly: false }];
      data.rawCsp = 'img-src *';

      data.loadFetchedPolicy(5);

      expect(data.rawCsp).toBe('img-src *');
    });

    it('forgets fetched policies on reset, template and quiz', () => {
      const data = app.createAlpineData();
      const fetched = [{ policy: "default-src 'self'", reportOnly: true }];

      data.fetchedPolicies = [...fetched];
      data.resetEditor();
      expect(data.fetchedPolicies).toEqual([]);

      data.fetchedPolicies = [...fetched];
      data.applyTemplate('test');
      expect(data.fetchedPolicies).toEqual([]);

      data.fetchedPolicies = [...fetched];
      data.applyQuizResults();
      expect(data.fetchedPolicies).toEqual([]);
    });
  });

  describe('colored CSP tokens', () => {
    it('renders directives, values and separators as text tokens', () => {
      const data = app.createAlpineData();
      data.directives = { 'default-src': ["'self'"], 'upgrade-insecure-requests': [] };

      const tokens = data.getColoredCspTokens();

      expect(tokens.map((t) => t.text).join('')).toBe("default-src 'self'; upgrade-insecure-requests");
      expect(tokens[0].classes).toContain('text-indigo-700');
      expect(tokens[2].classes).toContain('text-blue-700');
    });

    it('keeps markup in values as plain text', () => {
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'<img/src=x/onerror=alert(1)>'"] };

      const tokens = data.getColoredCspTokens();

      expect(tokens.map((t) => t.text)).toContain("'<img/src=x/onerror=alert(1)>'");
    });
  });

  describe('grouped findings', () => {
    const noBypass = "No bypass found; make sure that this URL doesn't serve JSONP replies or Angular libraries.";
    const possible = (value: string): EvaluationFinding => ({
      directive: 'script-src',
      description: noBypass,
      severity: 50,
      severityLabel: 'Medium (Possible)',
      value,
    });

    it('groups and counts findings whenever the policy is evaluated', () => {
      vi.mocked(mockEvaluator.evaluate).mockReturnValue([
        possible('a.example.com'),
        { directive: 'script-src', description: "'unsafe-inline' allows...", severity: 10, severityLabel: 'High', value: "'unsafe-inline'" },
        possible('b.example.com'),
      ]);
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };

      data.evaluateFindings();

      expect(data.findings).toHaveLength(3);
      expect(data.findingGroups.map((g) => g.severityLabel)).toEqual(['High', 'Medium (Possible)']);
      expect(data.findingGroups[1].values).toEqual(['a.example.com', 'b.example.com']);
      expect(data.findingCounts.map((c) => data.findingCountLabel(c))).toEqual(['1 High', '2 Medium (Possible)']);
    });

    it('shows the first values of a long group and the rest on request', () => {
      const values = Array.from({ length: 9 }, (_, i) => `host${i}.example.com`);
      vi.mocked(mockEvaluator.evaluate).mockReturnValue(values.map(possible));
      const data = app.createAlpineData();
      data.evaluateFindings();
      const group = data.findingGroups[0];

      expect(data.findingValuesLabel(group)).toBe('9 values:');
      expect(data.visibleFindingValues(group)).toHaveLength(6);
      expect(data.hiddenFindingValueCount(group)).toBe(3);
      expect(data.findingValuesToggleLabel(group)).toBe('+3 more');

      data.toggleFindingGroup(group);
      expect(data.visibleFindingValues(group)).toEqual(values);
      expect(data.findingValuesToggleLabel(group)).toBe('Show fewer');

      data.toggleFindingGroup(group);
      expect(data.visibleFindingValues(group)).toHaveLength(6);
    });

    it('labels a single value', () => {
      vi.mocked(mockEvaluator.evaluate).mockReturnValue([possible('a.example.com')]);
      const data = app.createAlpineData();
      data.evaluateFindings();

      expect(data.findingValuesLabel(data.findingGroups[0])).toBe('Value:');
      expect(data.hiddenFindingValueCount(data.findingGroups[0])).toBe(0);
    });

    it('clears the groups when the editor is reset', () => {
      vi.mocked(mockEvaluator.evaluate).mockReturnValueOnce([possible('a.example.com')]);
      const data = app.createAlpineData();
      data.evaluateFindings();
      expect(data.findingGroups).toHaveLength(1);

      data.resetEditor();

      expect(data.findingGroups).toEqual([]);
      expect(data.findingCounts).toEqual([]);
    });
  });

  describe('findings on chips', () => {
    const unsafeInline: EvaluationFinding = {
      directive: 'script-src',
      description: "'unsafe-inline' allows the execution of unsafe in-page scripts and event handlers.",
      severity: 10,
      severityLabel: 'High',
      value: "'unsafe-inline'",
    };
    const noBypass: EvaluationFinding = {
      directive: 'script-src',
      description: 'No bypass found.',
      severity: 50,
      severityLabel: 'Medium (Possible)',
      value: 'a.example.com',
    };
    const info: EvaluationFinding = {
      directive: 'script-src',
      description: 'Just so you know.',
      severity: 60,
      severityLabel: 'Info',
      value: 'b.example.com',
    };

    function createEvaluated(findings: EvaluationFinding[]) {
      vi.mocked(mockEvaluator.evaluate).mockReturnValue(findings);
      const data = app.createAlpineData();
      data.directives = {
        'script-src': ["'self'", "'unsafe-inline'", 'a.example.com', 'b.example.com'],
        'img-src': ['a.example.com'],
      };
      data.evaluateFindings();
      return data;
    }

    function addElement(attribute: string, value: string): HTMLElement {
      const element = document.createElement('span');
      element.setAttribute(attribute, value);
      element.tabIndex = -1;
      document.body.appendChild(element);
      return element;
    }

    let scrollIntoView: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      vi.useFakeTimers();
      // jsdom does not implement scrollIntoView.
      scrollIntoView = vi.fn();
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: scrollIntoView,
      });
    });

    afterEach(() => {
      vi.useRealTimers();
      document.body.innerHTML = '';
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    });

    it('marks a value with a confirmed finding with a filled dot and describes it', () => {
      const data = createEvaluated([unsafeInline, noBypass]);

      expect(data.hasChipMarker('script-src', "'unsafe-inline'")).toBe(true);
      expect(data.getChipMarkerClass('script-src', "'unsafe-inline'")).toBe('bg-red-500 border-red-500');
      expect(data.getChipMarkerLabel('script-src', "'unsafe-inline'")).toBe('High finding: ');
      expect(data.getChipTitle('script-src', "'unsafe-inline'")).toBe(`High: ${unsafeInline.description}`);
    });

    it('marks a value with a possible finding with a ring', () => {
      const data = createEvaluated([unsafeInline, noBypass]);

      expect(data.getChipMarkerClass('script-src', 'a.example.com')).toBe('border-orange-500');
      expect(data.getChipTitle('script-src', 'a.example.com')).toBe('Medium (Possible): No bypass found.');
    });

    it('leaves values without findings unmarked, including the same value in another directive', () => {
      const data = createEvaluated([unsafeInline, noBypass]);

      expect(data.hasChipMarker('script-src', "'self'")).toBe(false);
      expect(data.getChipTitle('script-src', "'self'")).toBeNull();
      expect(data.getChipMarkerLabel('script-src', "'self'")).toBe('');
      expect(data.hasChipMarker('img-src', 'a.example.com')).toBe(false);
    });

    it('describes an info finding without marking the value', () => {
      const data = createEvaluated([info]);

      expect(data.hasChipMarker('script-src', 'b.example.com')).toBe(false);
      expect(data.getChipTitle('script-src', 'b.example.com')).toBe('Info: Just so you know.');
    });

    it('updates the markers when the policy is evaluated again', () => {
      const data = createEvaluated([unsafeInline]);
      expect(data.hasChipMarker('script-src', "'unsafe-inline'")).toBe(true);

      vi.mocked(mockEvaluator.evaluate).mockReturnValue([]);
      data.removeValue('script-src', 1);

      expect(data.chipFindings).toEqual({});
      expect(data.hasChipMarker('script-src', "'unsafe-inline'")).toBe(false);
    });

    it('labels the button that follows a finding to its value', () => {
      const data = createEvaluated([unsafeInline]);

      expect(data.findingValueTitle(data.findingGroups[0], "'unsafe-inline'")).toBe("Show 'unsafe-inline' in script-src");
    });

    it('follows a finding to its chip: scrolls to it, focuses it and rings it for a moment', () => {
      const data = createEvaluated([unsafeInline]);
      const chip = addElement('data-chip', data.getChipKey('script-src', "'unsafe-inline'"));
      addElement('data-chip', data.getChipKey('script-src', "'self'"));

      data.showFindingValue('script-src', "'unsafe-inline'");

      expect(data.isChipHighlighted('script-src', "'unsafe-inline'")).toBe(true);
      expect(data.isChipHighlighted('script-src', "'self'")).toBe(false);
      expect(data.getChipClasses('script-src', "'unsafe-inline'")).toContain('ring-2');
      expect(data.getChipClasses('script-src', "'self'")).toBe('bg-blue-100 text-blue-800 border-blue-200');

      vi.advanceTimersByTime(0);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.instances[0]).toBe(chip);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
      expect(document.activeElement).toBe(chip);

      vi.advanceTimersByTime(2500);
      expect(data.isChipHighlighted('script-src', "'unsafe-inline'")).toBe(false);
    });

    it('does not animate the scroll when the user prefers reduced motion', () => {
      vi.mocked(window.matchMedia).mockImplementation(
        (query: string) => ({ matches: query.includes('reduce'), media: query }) as MediaQueryList
      );
      const data = createEvaluated([unsafeInline]);
      addElement('data-chip', data.getChipKey('script-src', "'unsafe-inline'"));

      data.showFindingValue('script-src', "'unsafe-inline'");
      vi.advanceTimersByTime(0);

      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
    });

    it('expands a collapsed directive before showing the chip', () => {
      const data = createEvaluated([unsafeInline]);
      data.toggleCollapse('script-src');
      data.toggleCollapse('img-src');

      data.showFindingValue('script-src', "'unsafe-inline'");

      expect(data.isCollapsed('script-src')).toBe(false);
      expect(data.isCollapsed('img-src')).toBe(true);
    });

    it('clears a search filter that hides the directive, and keeps one that does not', () => {
      const data = createEvaluated([unsafeInline]);

      data.directiveFilter = 'img-src';
      data.showFindingValue('script-src', "'unsafe-inline'");
      expect(data.directiveFilter).toBe('');

      data.directiveFilter = 'example';
      data.showFindingValue('script-src', "'unsafe-inline'");
      expect(data.directiveFilter).toBe('example');
    });

    it('restarts the ring when another finding is followed', () => {
      const data = createEvaluated([unsafeInline, noBypass]);

      data.showFindingValue('script-src', "'unsafe-inline'");
      vi.advanceTimersByTime(2000);
      data.showFindingValue('script-src', 'a.example.com');
      vi.advanceTimersByTime(2000);

      expect(data.isChipHighlighted('script-src', "'unsafe-inline'")).toBe(false);
      expect(data.isChipHighlighted('script-src', 'a.example.com')).toBe(true);

      vi.advanceTimersByTime(500);
      expect(data.isChipHighlighted('script-src', 'a.example.com')).toBe(false);
    });

    it('scrolls to the directive card when the chip is not on the page', () => {
      const data = createEvaluated([unsafeInline]);
      const card = addElement('data-directive', 'script-src');
      addElement('data-directive', 'img-src');

      data.showFindingValue('script-src', "'unsafe-inline'");
      vi.advanceTimersByTime(0);

      expect(scrollIntoView.mock.instances[0]).toBe(card);
    });

    it('does nothing more when neither the chip nor its card is on the page', () => {
      const data = createEvaluated([unsafeInline]);

      data.showFindingValue('script-src', "'unsafe-inline'");
      vi.advanceTimersByTime(0);

      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  describe('example policy', () => {
    it('loads the example as if it had been pasted, with a project name and URL', () => {
      const data = app.createAlpineData();
      data.showTemplates = true;
      data.showQuiz = true;

      data.loadExample();

      expect(data.projectName).toBe('Example Store');
      expect(data.projectUrl).toBe('https://example.com');
      expect(data.rawCsp).toContain("script-src 'self' 'unsafe-inline'");
      expect(mockParser.parse).toHaveBeenCalledWith(data.rawCsp);
      expect(Object.keys(data.directives)).toContain('script-src');
      expect(data.showTemplates).toBe(false);
      expect(data.showQuiz).toBe(false);
      expect(mockUrlState.save).toHaveBeenCalled();
    });

    it('replaces policies fetched from a website', () => {
      const data = app.createAlpineData();
      data.fetchedPolicies = [{ policy: "default-src 'self'", reportOnly: false }];

      data.loadExample();

      expect(data.fetchedPolicies).toEqual([]);
    });
  });

  describe('allowing a blocked URL', () => {
    const blocked = (): UrlMatchResult => ({
      allowed: false,
      testedUrl: 'https://cdn.vendor.com/lib.js',
      resourceType: 'script',
      effectiveDirective: 'script-src-elem',
      appliedDirective: 'script-src',
      matchedSource: null,
      reason: 'Blocked by script-src: no source matches https://cdn.vendor.com/lib.js.',
      notes: [],
    });

    it('suggests how to allow a blocked URL', () => {
      vi.mocked(mockUrlMatcher.match).mockReturnValueOnce(blocked());
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.urlTestInput = 'https://cdn.vendor.com/lib.js';

      data.testUrl();

      const option = data.allowSuggestion!.options[0];
      expect(option.title).toBe('Add https://cdn.vendor.com to script-src');
      expect(data.allowOptionPreview(option)).toBe("script-src 'self' https://cdn.vendor.com");
      expect(data.allowOptionPreviewBase(option)).toBe("script-src 'self'");
      expect(data.allowOptionRisks(option)).toEqual([]);
    });

    it('has no suggestion for an allowed URL', () => {
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.urlTestInput = 'https://example.com/app.js';

      data.testUrl();

      expect(data.urlTestResult?.allowed).toBe(true);
      expect(data.allowSuggestion).toBeNull();
    });

    it('flags options that would add a high finding', () => {
      vi.mocked(mockUrlMatcher.match).mockReturnValueOnce(blocked());
      vi.mocked(mockEvaluator.evaluate).mockImplementation((csp: string) =>
        csp.includes('cdn.vendor.com')
          ? [{ directive: 'script-src', description: 'cdn.vendor.com hosts JSONP.', severity: 10, severityLabel: 'High', value: 'https://cdn.vendor.com' }]
          : []
      );
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.urlTestInput = 'https://cdn.vendor.com/lib.js';

      data.testUrl();

      const option = data.allowSuggestion!.options[0];
      expect(data.allowOptionRisks(option).map((f) => f.description)).toEqual(['cdn.vendor.com hosts JSONP.']);
    });

    it('applies an option to the policy and tests the URL again', () => {
      vi.mocked(mockUrlMatcher.match).mockReturnValueOnce(blocked());
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.urlTestInput = 'https://cdn.vendor.com/lib.js';
      data.testUrl();

      data.applyAllowOption(data.allowSuggestion!.options[0]);

      expect(data.directives['script-src']).toEqual(["'self'", 'https://cdn.vendor.com']);
      expect(mockUrlState.save).toHaveBeenCalled();
      expect(mockUrlMatcher.match).toHaveBeenLastCalledWith(data.directives, 'https://cdn.vendor.com/lib.js', 'script', '');
      expect(data.urlTestResult?.allowed).toBe(true);
      expect(data.allowSuggestion).toBeNull();
      expect(data.toastMessage).toBe('Updated script-src');
    });

    it('clears the suggestion when the editor is reset', () => {
      vi.mocked(mockUrlMatcher.match).mockReturnValueOnce(blocked());
      const data = app.createAlpineData();
      data.directives = { 'script-src': ["'self'"] };
      data.urlTestInput = 'https://cdn.vendor.com/lib.js';
      data.testUrl();

      data.resetEditor();

      expect(data.allowSuggestion).toBeNull();
      expect(data.allowRisks).toEqual({});
    });
  });

  describe('panel toggles', () => {
    it('toggles templates and closes the quiz', () => {
      const data = app.createAlpineData();
      data.showQuiz = true;

      data.toggleTemplates();
      expect(data.showTemplates).toBe(true);
      expect(data.showQuiz).toBe(false);

      data.toggleTemplates();
      expect(data.showTemplates).toBe(false);
    });

    it('closes templates when the quiz starts', () => {
      const data = app.createAlpineData();
      data.showTemplates = true;

      data.startQuiz();

      expect(data.showTemplates).toBe(false);
      expect(data.showQuiz).toBe(true);
    });
  });
});
