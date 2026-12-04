/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { ArcingBoard } from './components/ArcingBoard';
import { bibleBooks } from './utils/bible';
import { NumberPicker } from './components/NumberPicker';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RelationsGuide } from './components/RelationsGuide';
import { SavedAnalysesModal } from './components/SavedAnalysesModal';
import { AiAnalysisPanel } from './components/AiAnalysisPanel';
import { CustomTextModal } from './components/CustomTextModal';
import { Proposition, parseText, sanitizePropositions } from './utils/parser';
import { fetchBibleText } from './utils/api';
import { BookOpen, Save, FolderOpen, FilePlus2, LogIn, LogOut, Copy, Edit2, Check, CheckCircle2, AlertTriangle, Sparkles, KeyRound, ClipboardPaste, Search } from 'lucide-react';
import { SavedAnalysis, ArcNodeData } from './types';
import {
  db,
  auth,
  loginWithGoogle,
  logout,
  generateAnalysisId,
  checkRedirectLogin,
  AuthDiagnosticError,
  isLocalAuthProxyAvailable,
  restoreSessionFromKey,
  LoginMode,
} from './utils/firebase';
import { LoginHelpModal } from './components/LoginHelpModal';
import { SessionTransferModal } from './components/SessionTransferModal';
import { parseBibleReference, isAiAnalysisMatchingText } from './utils/analysisValidator';
import { collection, doc, onSnapshot, setDoc, deleteDoc, query, where } from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('Análise sem título');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState('');
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification(prev => prev?.message === message ? null : prev);
    }, 4000);
  };
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginHelp, setLoginHelp] = useState<{
    isOpen: boolean;
    errorCode: string;
    errorMessage?: string;
    proxyAvailable: boolean;
  }>({
    isOpen: false,
    errorCode: '',
    proxyAvailable: false,
  });

  const handleLogin = useCallback(async (mode: LoginMode = 'auto') => {
    setIsLoggingIn(true);
    try {
      await loginWithGoogle(mode);
      setLoginHelp(prev => ({ ...prev, isOpen: false }));
    } catch (err: any) {
      if (err instanceof AuthDiagnosticError) {
        setLoginHelp({
          isOpen: true,
          errorCode: err.code,
          errorMessage: err.message,
          proxyAvailable: err.proxyAvailable,
        });
      } else {
        const code = err?.code || 'auth/unknown';
        if (
          code === 'auth/unauthorized-domain' ||
          code === 'auth/network-request-failed' ||
          code === 'auth/internal-error'
        ) {
          const proxyAvailable = await isLocalAuthProxyAvailable();
          setLoginHelp({
            isOpen: true,
            errorCode: code,
            errorMessage: err?.message,
            proxyAvailable,
          });
        } else if (code === 'auth/popup-closed-by-user') {
          showNotification('Janela de login fechada. Clique em "Entrar com Google" para tentar novamente.', 'error');
        } else if (code !== 'auth/cancelled-popup-request') {
          showNotification('Erro ao entrar com Google: ' + (err?.message || 'Tente novamente'), 'error');
        }
      }
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const [propositions, setPropositions] = useState<Proposition[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isSavedModalOpen, setIsSavedModalOpen] = useState(false);
  const [isSessionTransferOpen, setIsSessionTransferOpen] = useState(false);
  const [isCustomTextOpen, setIsCustomTextOpen] = useState(false);
  const [quickRef, setQuickRef] = useState('');

  const openManualKeyLogin = useCallback(async () => {
    const proxyAvailable = await isLocalAuthProxyAvailable();
    setLoginHelp({
      isOpen: true,
      errorCode: 'manual-key',
      proxyAvailable,
    });
  }, []);
  const [arcNodes, setArcNodes] = useState<ArcNodeData[]>([]);
  const [selectedBook, setSelectedBook] = useState('Gênesis');
  const [selectedChapter, setSelectedChapter] = useState('1');
  const [selectedStartVerse, setSelectedStartVerse] = useState('');
  const [selectedEndVerse, setSelectedEndVerse] = useState('');
  const [savedItems, setSavedItems] = useState<SavedAnalysis[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [aiAnalysisText, setAiAnalysisText] = useState<string | null>(null);
  const [isAnalyzingFull, setIsAnalyzingFull] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [isAiPanelMaximized, setIsAiPanelMaximized] = useState(false);
  const [aiPanelWidth, setAiPanelWidth] = useState(() => {
    if (typeof window !== 'undefined') {
      return Math.min(800, Math.max(380, Math.round(window.innerWidth * 0.52)));
    }
    return 650;
  });
  const [aiPanelHeight, setAiPanelHeight] = useState(() => {
    if (typeof window !== 'undefined') {
      return Math.min(480, Math.max(260, Math.round(window.innerHeight * 0.45)));
    }
    return 380;
  });
  const isDragging = React.useRef<'width' | 'height' | false>(false);
  const activeAbortControllerRef = React.useRef<AbortController | null>(null);

  // Auto-adapt panel size when the window is resized
  React.useEffect(() => {
    const handleWindowResize = () => {
      setAiPanelWidth(prev => {
        const maxAllowed = Math.max(320, window.innerWidth - 60);
        return Math.min(prev, maxAllowed);
      });
      setAiPanelHeight(prev => {
        const maxAllowed = Math.max(180, window.innerHeight - 120);
        return Math.min(prev, maxAllowed);
      });
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  React.useEffect(() => {
    const handleMove = (e: MouseEvent | TouchEvent) => {
      if (!isDragging.current) return;
      if (e.cancelable) e.preventDefault();
      
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
      
      if (isDragging.current === 'width') {
        const newWidth = window.innerWidth - clientX;
        const minWidth = 320;
        const maxWidth = Math.max(minWidth, window.innerWidth - 60);
        if (newWidth >= minWidth && newWidth <= maxWidth) {
          setAiPanelWidth(newWidth);
        }
      } else if (isDragging.current === 'height') {
        const newHeight = window.innerHeight - clientY;
        const minHeight = 180;
        const maxHeight = Math.max(minHeight, window.innerHeight - 110);
        if (newHeight >= minHeight && newHeight <= maxHeight) {
          setAiPanelHeight(newHeight);
        }
      }
    };
    const handleUp = () => {
      if (isDragging.current) {
        isDragging.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleUp);
    };
  }, []);
  const [activePicker, setActivePicker] = useState<'chapter' | 'startVerse' | 'endVerse' | null>(null);
  
  const chapterBtnRef = React.useRef<HTMLButtonElement>(null);
  const startVerseBtnRef = React.useRef<HTMLButtonElement>(null);
  const endVerseBtnRef = React.useRef<HTMLButtonElement>(null);
  
  const currentBookData = bibleBooks.find(b => b.name === selectedBook);
  const maxChapters = currentBookData?.chapters || 150;
  const maxVerses = 176; // Psalm 119 has 176 verses


  // Listen for auth state changes, complete redirect login, or restore #session= link
  useEffect(() => {
    const processSessionHash = () => {
      if (typeof window !== 'undefined' && window.location.hash.includes('session=')) {
        const rawHash = window.location.hash;
        // Immediately strip session token from address bar for security
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        const params = new URLSearchParams(rawHash.replace(/^#/, ''));
        const sessionToken = params.get('session');
        if (sessionToken) {
          restoreSessionFromKey(sessionToken)
            .then((info) => {
              showNotification(`Conectado como ${info.displayName}!`);
            })
            .catch(async (err: any) => {
              const proxyAvailable = await isLocalAuthProxyAvailable();
              setLoginHelp({
                isOpen: true,
                errorCode: 'manual-key',
                errorMessage: err?.message,
                proxyAvailable,
              });
              showNotification(err?.message || 'Não foi possível restaurar o link de sessão.', 'error');
            });
        }
      }
    };

    processSessionHash();
    window.addEventListener('hashchange', processSessionHash);

    checkRedirectLogin()
      .then((redirectUser) => {
        if (redirectUser) {
          showNotification(`Bem-vindo, ${redirectUser.displayName?.split(' ')[0] || redirectUser.email}!`);
        }
      })
      .catch(async (err: any) => {
        const proxyAvailable = await isLocalAuthProxyAvailable();
        setLoginHelp({
          isOpen: true,
          errorCode: err?.code || 'auth/redirect-failed',
          errorMessage: err?.message,
          proxyAvailable,
        });
      });

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setLoginHelp(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      }
    });
    return () => {
      window.removeEventListener('hashchange', processSessionHash);
      unsubscribe();
    };
  }, []);

  // Migrate legacy saved items that don't have a userId
  useEffect(() => {
    if (!user) return;
    
    const legacyIds = [
      "0df0fabf-adb5-4870-a628-29a669dae226",
      "3bed21f3-9031-4126-b533-b61170e88d1a",
      "9efda57b-25ff-44c8-a250-a47db1fe5c36",
      "ba739aca-b46d-4ab2-a909-4c61b7af15a2",
      "c1af43a9-5bda-409a-8f59-45ae2fbbb107",
      "dea4b933-7392-4fe0-9fd8-842ee68e7540"
    ];
    
    // We import getDoc for this
    import('firebase/firestore').then(({ getDoc }) => {
      legacyIds.forEach(async (id) => {
        try {
          const docRef = doc(db, 'analyses', id);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const data = docSnap.data();
            if (!data.userId) {
              await setDoc(docRef, { userId: user.uid, userEmail: user.email }, { merge: true });
            }
          }
        } catch (err) {
          // Ignore errors, likely already migrated or unauthorized
        }
      });
    });
  }, [user]);

  // Sync the list of saved analyses automatically from Firestore
  useEffect(() => {
    if (!user) {
      setSavedItems([]);
      return;
    }
    const colRef = collection(db, 'analyses');
    const q = query(colRef, where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items: SavedAnalysis[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        items.push({
          id: docSnap.id,
          title: data.title || 'Sem título',
          text: data.text || '',
          propositions: data.propositions ? sanitizePropositions(JSON.parse(data.propositions)) : undefined,
          arcNodes: data.arcNodes ? JSON.parse(data.arcNodes) : undefined,
          aiAnalysisText: data.aiAnalysisText,
          updatedAt: data.updatedAt || 0
        });
      });
      // Sort by recently updated
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      setSavedItems(items);
    }, (error) => {
      console.error("Error fetching analyses:", error);
    });

    return () => unsubscribe();
  }, [user]);

  // Sync current active document if someone else edits it
  useEffect(() => {
    if (!currentId) return;
    const docRef = doc(db, 'analyses', currentId);
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.metadata.hasPendingWrites) return; // Ignore our own local updates
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.title !== undefined) setTitle(data.title);
        if (data.text !== undefined) {
          setText(data.text);
        }
        if (data.propositions !== undefined) {
          try {
            setPropositions(sanitizePropositions(JSON.parse(data.propositions)));
          } catch (e) {}
        } else if (data.text !== undefined) {
          setPropositions(parseText(data.text));
        }
        if (data.arcNodes !== undefined) {
          try {
            setArcNodes(JSON.parse(data.arcNodes));
          } catch (e) {}
        }
        if (data.aiAnalysisText !== undefined) {
          if (isAiAnalysisMatchingText(data.aiAnalysisText, data.text || text, data.title || title)) {
            setAiAnalysisText(data.aiAnalysisText);
          }
        }
      }
    });
    return () => unsubscribe();
  }, [currentId]);

  const updateRemote = useCallback((updates: Partial<SavedAnalysis>, id: string | null = currentId) => {
    if (!id) return;
    const docRef = doc(db, 'analyses', id);
    setDoc(docRef, { ...updates, updatedAt: Date.now() }, { merge: true }).catch(console.error);
  }, [currentId]);

  const handleSetText = (val: string) => {
    setText(val);
    if (currentId) updateRemote({ text: val });
  };

  const handleSetPropositions = (valOrFn: any) => {
    setPropositions(prev => {
      const nextProps = typeof valOrFn === 'function' ? valOrFn(prev) : valOrFn;
      if (currentId) updateRemote({ propositions: JSON.stringify(nextProps) } as any);
      return nextProps;
    });
  };

  const handleSetArcNodes = (valOrFn: any) => {
    setArcNodes(prev => {
      const nextNodes = typeof valOrFn === 'function' ? valOrFn(prev) : valOrFn;
      if (currentId) updateRemote({ arcNodes: JSON.stringify(nextNodes) } as any);
      return nextNodes;
    });
  };

  const handleSave = async (forceNew: boolean = false) => {
    if (!text.trim() && arcNodes.length === 0) {
      showNotification('Insira um texto bíblico ou crie arcos antes de salvar.', 'error');
      return;
    }
    if (!user) {
      showNotification('Você precisa fazer login com o Google primeiro para salvar na nuvem.', 'error');
      return;
    }
    
    let newTitle = title.trim();
    if ((!newTitle || newTitle === 'Análise sem título') && text.trim()) {
      newTitle = text.trim().split('\n')[0].substring(0, 50);
      if (newTitle.length === 50) newTitle += '...';
      setTitle(newTitle);
    }
    if (!newTitle) newTitle = 'Análise sem título';
    newTitle = newTitle.substring(0, 150);

    const isCreatingNew = forceNew || !currentId;
    const idToSave = isCreatingNew ? generateAnalysisId() : currentId;
    
    try {
      const docRef = doc(db, 'analyses', idToSave);
      await setDoc(docRef, {
        title: newTitle,
        text: text,
        propositions: JSON.stringify(propositions),
        arcNodes: JSON.stringify(arcNodes),
        aiAnalysisText: aiAnalysisText || null,
        updatedAt: Date.now(),
        userId: user.uid,
        userEmail: user.email || ''
      }, { merge: true });

      setCurrentId(idToSave);
      showNotification(
        isCreatingNew 
          ? '✓ Nova análise salva na nuvem com sucesso!' 
          : '✓ Alterações salvas na nuvem!',
        'success'
      );
    } catch (err: any) {
      console.error("Save error:", err);
      showNotification('Erro ao salvar na nuvem: ' + (err?.message || 'Erro desconhecido'), 'error');
    }
  };

  const handleSaveRef = React.useRef(handleSave);
  handleSaveRef.current = handleSave;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveRef.current(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleDuplicate = async (item: SavedAnalysis) => {
    if (!user) {
      showNotification('Você precisa fazer login com o Google para duplicar análises.', 'error');
      return;
    }
    const newId = generateAnalysisId();
    const newTitle = `${item.title} (Cópia)`.substring(0, 150);
    try {
      const docRef = doc(db, 'analyses', newId);
      await setDoc(docRef, {
        title: newTitle,
        text: item.text || '',
        propositions: item.propositions ? JSON.stringify(item.propositions) : JSON.stringify([]),
        arcNodes: item.arcNodes ? JSON.stringify(item.arcNodes) : JSON.stringify([]),
        aiAnalysisText: item.aiAnalysisText || null,
        updatedAt: Date.now(),
        userId: user.uid,
        userEmail: user.email || ''
      });
      setCurrentId(newId);
      setTitle(newTitle);
      setText(item.text || '');
      setArcNodes(item.arcNodes || []);
      setPropositions(item.propositions || parseText(item.text || ''));
      setAiAnalysisText(item.aiAnalysisText || null);
      setShowAiPanel(!!item.aiAnalysisText);
      setIsSavedModalOpen(false);
      showNotification('✓ Cópia da análise salva na nuvem!', 'success');
    } catch (err: any) {
      console.error("Duplicate failed:", err);
      showNotification('Erro ao duplicar análise: ' + (err?.message || ''), 'error');
    }
  };

  const getApiEndpoints = useCallback((path: '/api/parse' | '/api/full-analysis'): string[] => {
    const endpoints: string[] = [path];
    const cloudFallbackOrigin = 'https://ais-pre-5ditejr32w3yk3qsglbmer-408764717527.us-east1.run.app';
    if (typeof window !== 'undefined' && window.location.origin !== cloudFallbackOrigin) {
      endpoints.push(`${cloudFallbackOrigin}${path}`);
    }
    return endpoints;
  }, []);

  const runAiFullAnalysis = useCallback(async (
    textToAnalyze: string,
    targetDocId: string | null = null,
    passageLabel?: string
  ) => {
    if (!textToAnalyze || !textToAnalyze.trim()) {
      showNotification("Texto bíblico vazio para gerar Análise IA.", "error");
      return;
    }

    // Cancel any previous stream in progress so it NEVER bleeds into another passage!
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeAbortControllerRef.current = controller;

    setAiAnalysisText(null);
    setIsAnalyzingFull(true);
    setShowAiPanel(true);

    const endpoints = getApiEndpoints('/api/full-analysis');
    let lastErr: any = null;

    for (const endpoint of endpoints) {
      if (controller.signal.aborted) return;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: textToAnalyze }),
          signal: controller.signal
        });

        if (!res.ok) {
          let errDetail = `Falha no servidor (${res.status})`;
          try {
            const errJson = await res.json();
            if (errJson?.error) errDetail = errJson.error;
          } catch {
            // ignore JSON parse error
          }
          throw new Error(errDetail);
        }
        if (!res.body) throw new Error("Sem resposta do servidor.");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        let fullText = "";
        let initializedStreamUi = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (controller.signal.aborted) {
            return;
          }
          const chunk = decoder.decode(value, { stream: true });
          if (!chunk) continue;

          // Guard against static hosts returning an HTML page on 200 fallback
          if (!initializedStreamUi) {
            const trimmedChunk = (fullText + chunk).trimStart();
            if (trimmedChunk.startsWith('<!DOCTYPE') || trimmedChunk.startsWith('<html')) {
              throw new Error('Endpoint estático sem backend IA.');
            }
            initializedStreamUi = true;
            setAiAnalysisText("");
            setIsAnalyzingFull(false);
          }

          fullText += chunk;
          setAiAnalysisText(prev => (prev || "") + chunk);
        }

        if (!fullText.trim()) {
          throw new Error("Resposta vazia da IA.");
        }

        if (!controller.signal.aborted) {
          if (targetDocId) {
            updateRemote({ aiAnalysisText: fullText }, targetDocId);
          }
          showNotification('✓ Análise Exegética IA concluída!', 'success');
        }
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          return;
        }
        lastErr = err;
        console.warn(`Attempt on ${endpoint} failed:`, err?.message || err);
      }
    }

    if (!controller.signal.aborted) {
      console.error("Failed to fetch full analysis across all endpoints:", lastErr);
      setAiAnalysisText("Erro ao processar análise avançada com a IA. Clique em 'Atualizar IA' para tentar novamente.");
      setIsAnalyzingFull(false);
      showNotification("Erro ao processar Análise Exegética IA.", "error");
    }
  }, [updateRemote, getApiEndpoints]);

  const handleLoad = (item: SavedAnalysis) => {
    // 1. Immediately abort any in-flight AI streams
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }

    setCurrentId(item.id);
    setTitle(item.title);
    setText(item.text || '');
    setArcNodes(item.arcNodes || []);
    setPropositions(item.propositions || parseText(item.text || ''));

    // 2. Synchronize the Bible selector dropdowns with the loaded passage
    const parsed = parseBibleReference(item.title) || parseBibleReference(item.text || '');
    if (parsed) {
      setSelectedBook(parsed.bookName);
      setSelectedChapter(parsed.chapter);
      setSelectedStartVerse(parsed.startVerse);
      setSelectedEndVerse(parsed.endVerse);
    }

    // 3. Verify that the saved AI analysis genuinely corresponds to this passage
    const isMatching = isAiAnalysisMatchingText(item.aiAnalysisText, item.text || '', item.title);

    if (item.aiAnalysisText && isMatching) {
      setAiAnalysisText(item.aiAnalysisText);
      setShowAiPanel(true);
    } else if (item.aiAnalysisText && !isMatching) {
      // Detected mismatch (e.g. Jo 17:26 stored inside Jo 17:11-12)
      console.warn(`[ArcingStudio] AI analysis mismatch for "${item.title}". Correcting automatically...`);
      setAiAnalysisText(null);
      setShowAiPanel(true);
      showNotification(`Passagem carregada: corrigindo e gerando Análise Exegética IA exata para ${item.title}...`, 'success');
      if (item.text && item.text.trim()) {
        runAiFullAnalysis(item.text, item.id, item.title);
      }
    } else {
      setAiAnalysisText(null);
      setShowAiPanel(false);
    }

    setIsSavedModalOpen(false);
    setTimeout(() => {
      document.getElementById('board-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'analyses', id));
      if (currentId === id) {
        handleNew();
      }
      showNotification('Análise excluída com sucesso.');
    } catch (err) {
      console.error("Failed to delete", err);
      showNotification('Erro ao excluir análise', 'error');
    }
  };

  const handleNew = () => {
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }
    setCurrentId(null);
    setTitle('Análise sem título');
    setText('');
    setArcNodes([]);
    setPropositions([]);
    setAiAnalysisText(null);
    setShowAiPanel(false);
    setIsAiPanelMaximized(false);
  };

  const runSegmentationAndAnalysis = async (textToParse: string, newTitle: string) => {
    setArcNodes([]);

    let parsed: Proposition[] = [];
    const parseEndpoints = getApiEndpoints('/api/parse');
    let parseSucceeded = false;

    for (const endpoint of parseEndpoints) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: textToParse })
        });
        if (response.ok) {
          const data = await response.json();
          const cleaned = sanitizePropositions(data);
          if (cleaned.length > 0) {
            parsed = cleaned;
            parseSucceeded = true;
            break;
          }
        }
      } catch (e) {
        console.warn(`Parse attempt on ${endpoint} failed:`, e);
      }
    }

    if (!parseSucceeded) {
      console.warn("Falling back to local parsing");
      parsed = parseText(textToParse);
    }

    setPropositions(parsed);
    setIsAnalyzing(false);

    // Trigger Full Analysis with proper tracking
    runAiFullAnalysis(textToParse, null, newTitle);
  };

  const analyzeReference = async (
    book: string,
    chapter: string,
    startVerse: string,
    endVerse: string
  ) => {
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }

    setSelectedBook(book);
    setSelectedChapter(chapter);
    setSelectedStartVerse(startVerse);
    setSelectedEndVerse(endVerse);
    setIsAnalyzing(true);

    const refString = `${book} ${chapter}${startVerse ? ':' + startVerse : ''}${startVerse && endVerse && endVerse !== startVerse ? '-' + endVerse : ''}`;

    const fetchedText = await fetchBibleText(refString);
    if (!fetchedText) {
      showNotification("Referência não encontrada. Verifique se o livro, capítulo e versículos estão corretos.", "error");
      setIsAnalyzing(false);
      return;
    }

    // Starting analysis of a new passage resets currentId so it NEVER overwrites previous analyses!
    setCurrentId(null);
    setTitle(refString);
    setText(fetchedText);

    await runSegmentationAndAnalysis(fetchedText, refString);
  };

  const handleAnalyze = async () => {
    await analyzeReference(selectedBook, selectedChapter, selectedStartVerse, selectedEndVerse);
  };

  const handleQuickRefSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickRef.trim();
    if (!raw) return;

    const parsed = parseBibleReference(raw);
    if (!parsed) {
      showNotification('Referência não reconhecida. Exemplos: Rm 8:1-4, Fp 2:5-11 ou João 17:11-12.', 'error');
      return;
    }

    setQuickRef('');
    await analyzeReference(parsed.bookName, parsed.chapter, parsed.startVerse, parsed.endVerse);
  };

  const handleCustomTextSubmit = async (customTitle: string, customText: string) => {
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }

    setIsAnalyzing(true);
    setCurrentId(null);
    setTitle(customTitle);
    setText(customText);

    await runSegmentationAndAnalysis(customText, customTitle);
  };

  return (
    <div className="flex flex-col h-full w-full bg-slate-50 text-slate-900 font-sans overflow-hidden">
      <header className="h-14 border-b bg-white flex items-center justify-between px-3 sm:px-6 shrink-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gradient-to-br from-indigo-600 to-indigo-800 rounded-lg shadow-sm flex items-center justify-center text-white ring-1 ring-indigo-900/10 shrink-0">
            <span className="font-serif font-bold text-[22px] leading-none drop-shadow-sm pb-0.5">ב</span>
          </div>
          <h1 className="hidden lg:flex items-baseline gap-2 whitespace-nowrap">
            <span className="font-serif font-semibold tracking-tight text-slate-900 text-base">
              Hermenêutica Digital
            </span>
            <span className="text-xs font-medium text-slate-400">
              Método Arcing
            </span>
          </h1>

          {/* Editable Title Badge */}
          {isEditingTitle ? (
            <div className="flex items-center gap-1 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-0.5">
              <input
                type="text"
                value={tempTitle}
                onChange={(e) => setTempTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const final = tempTitle.trim() || 'Análise sem título';
                    setTitle(final);
                    setIsEditingTitle(false);
                    if (currentId) updateRemote({ title: final });
                  } else if (e.key === 'Escape') {
                    setIsEditingTitle(false);
                  }
                }}
                className="text-xs font-semibold text-indigo-900 bg-transparent focus:outline-none w-36 sm:w-56"
                autoFocus
                placeholder="Título da análise..."
              />
              <button
                onClick={() => {
                  const final = tempTitle.trim() || 'Análise sem título';
                  setTitle(final);
                  setIsEditingTitle(false);
                  if (currentId) updateRemote({ title: final });
                }}
                className="p-0.5 text-emerald-600 hover:text-emerald-700"
                title="Confirmar nome"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                setTempTitle(title === 'Análise sem título' ? '' : title);
                setIsEditingTitle(true);
              }}
              className="flex items-center gap-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/60 px-2.5 py-1 rounded-lg transition-colors max-w-[170px] sm:max-w-[260px] text-left group"
              title="Clique para renomear esta análise"
            >
              <span className="truncate">{title}</span>
              <Edit2 className="w-3 h-3 text-indigo-400 group-hover:text-indigo-600 shrink-0" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button 
            onClick={handleNew}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            title="Iniciar nova análise em branco"
          >
            <FilePlus2 className="w-4 h-4 text-slate-500" />
            <span className="hidden sm:inline">Nova</span>
          </button>
          <button 
            onClick={() => handleSave(false)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors shadow-sm"
            title={currentId ? "Salvar alterações na análise atual" : "Salvar análise na nuvem"}
          >
            <Save className="w-4 h-4" />
            <span className="hidden sm:inline">{currentId ? 'Salvar' : 'Salvar Nuvem'}</span>
          </button>
          {currentId && (
            <button 
              onClick={() => handleSave(true)}
              className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs sm:text-sm font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 rounded-lg transition-colors"
              title="Salvar como uma nova análise na nuvem (mantém a anterior)"
            >
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Salvar Nova</span>
            </button>
          )}
          <button 
            onClick={() => setIsSavedModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            title="Ver todas as análises salvas na nuvem"
          >
            <FolderOpen className="w-4 h-4 text-indigo-600" />
            <span className="hidden sm:inline">Salvos</span>
            <span className="px-1.5 py-0.2 bg-indigo-600 text-white rounded-full text-[11px] font-bold">
              {savedItems.length}
            </span>
          </button>
          <div className="w-px h-6 bg-slate-200 mx-0.5 sm:mx-1 self-center"></div>
          <button 
            onClick={() => setIsGuideOpen(true)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden lg:inline">Guia</span>
          </button>
          
          <div className="w-px h-6 bg-slate-200 mx-0.5 sm:mx-1 self-center"></div>
          
          {user ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="hidden sm:flex items-center gap-2 pr-1">
                {user.photoURL ? (
                  <img src={user.photoURL} alt="Avatar" className="w-6 h-6 rounded-full" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
                    {user.email?.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-medium text-slate-600 max-w-[90px] truncate">
                  {user.displayName?.split(' ')[0] || user.email?.split('@')[0]}
                </span>
              </div>
              <button
                onClick={() => setIsSessionTransferOpen(true)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/70 rounded-lg transition-colors"
                title="Gerar link ou chave para entrar no navegador do trabalho"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Conectar Trabalho</span>
              </button>
              <button 
                onClick={logout}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 hover:text-red-600 rounded-lg transition-colors"
                title="Sair"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button 
                onClick={() => handleLogin('auto')}
                disabled={isLoggingIn}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span className="hidden sm:inline">{isLoggingIn ? 'Entrando...' : 'Entrar com Google'}</span>
              </button>
              <button
                onClick={openManualKeyLogin}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                title="Entrar em navegador gerenciado (trabalho) usando Chave ou Link do celular"
              >
                <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                <span className="hidden md:inline">Chave</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex flex-col flex-1 overflow-hidden">
        {/* Text Input Section */}
        <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 z-10 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedBook}
              onChange={(e) => setSelectedBook(e.target.value)}
              aria-label="Livro bíblico"
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 text-slate-700 font-medium text-xs sm:text-sm"
            >
              {bibleBooks.map(b => (
                <option key={b.id} value={b.name}>{b.name}</option>
              ))}
            </select>

            <div className="flex items-center gap-1">
              <span className="text-slate-500 font-medium text-xs">Cap:</span>
              <button
                ref={chapterBtnRef}
                onClick={() => setActivePicker('chapter')}
                className="w-11 h-8 px-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono text-xs font-semibold tabular-nums flex items-center justify-center transition-colors"
              >
                {selectedChapter || '-'}
              </button>
              {activePicker === 'chapter' && (
                <NumberPicker
                  title="Selecionar Capítulo"
                  value={selectedChapter}
                  onChange={setSelectedChapter}
                  max={maxChapters}
                  anchorEl={chapterBtnRef.current}
                  onClose={() => setActivePicker(null)}
                />
              )}
            </div>

            <div className="flex items-center gap-1">
              <span className="text-slate-500 font-medium text-xs ml-1">Vers:</span>
              <button
                ref={startVerseBtnRef}
                onClick={() => setActivePicker('startVerse')}
                className="w-11 h-8 px-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono text-xs font-semibold tabular-nums flex items-center justify-center transition-colors"
              >
                {selectedStartVerse || '-'}
              </button>
              {activePicker === 'startVerse' && (
                <NumberPicker
                  title="Versículo Inicial"
                  value={selectedStartVerse}
                  onChange={setSelectedStartVerse}
                  max={maxVerses}
                  allowEmpty
                  anchorEl={startVerseBtnRef.current}
                  onClose={() => setActivePicker(null)}
                />
              )}
              <span className="text-slate-400 text-xs">-</span>
              <button
                ref={endVerseBtnRef}
                onClick={() => setActivePicker('endVerse')}
                className="w-11 h-8 px-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono text-xs font-semibold tabular-nums flex items-center justify-center transition-colors"
              >
                {selectedEndVerse || '-'}
              </button>
              {activePicker === 'endVerse' && (
                <NumberPicker
                  title="Versículo Final"
                  value={selectedEndVerse}
                  onChange={setSelectedEndVerse}
                  max={maxVerses}
                  allowEmpty
                  anchorEl={endVerseBtnRef.current}
                  onClose={() => setActivePicker(null)}
                />
              )}
            </div>

            <div className="hidden xl:block w-px h-5 bg-slate-200 mx-0.5" />

            {/* Quick Reference Jump */}
            <form onSubmit={handleQuickRefSubmit} className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={quickRef}
                onChange={(e) => setQuickRef(e.target.value)}
                placeholder="Ir para: Rm 8:1-4"
                aria-label="Atalho de referência bíblica"
                className="pl-8 pr-2.5 h-8 w-40 sm:w-44 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 text-slate-700 placeholder:text-slate-400 transition-colors"
              />
            </form>
          </div>

          <div className="flex gap-2 shrink-0 flex-wrap items-center">
            <button
              onClick={handleAnalyze}
              disabled={isAnalyzing || !selectedChapter}
              className="bg-indigo-600 text-white px-4 py-1.5 text-xs sm:text-sm rounded-lg font-medium hover:bg-indigo-700 disabled:bg-indigo-400 disabled:cursor-not-allowed transition-colors shadow-xs flex items-center justify-center whitespace-nowrap shrink-0"
            >
              {isAnalyzing ? 'Carregando...' : 'Carregar e Analisar'}
            </button>
            <button
              onClick={() => setIsCustomTextOpen(true)}
              disabled={isAnalyzing}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm rounded-lg font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0"
              title="Colar qualquer tradução bíblica ou texto livre para analisar"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-indigo-600" />
              <span>Texto Livre</span>
            </button>
            {(propositions.length > 0 || text.trim().length > 0 || aiAnalysisText || isAnalyzingFull) && (
              <button
                onClick={() => {
                  setShowAiPanel(prev => {
                    const next = !prev;
                    if (next && !aiAnalysisText && !isAnalyzingFull && text.trim()) {
                      runAiFullAnalysis(text, currentId, title);
                    }
                    return next;
                  });
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 border ${
                  showAiPanel
                    ? 'bg-indigo-100 text-indigo-800 hover:bg-indigo-200 border-indigo-200'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600'
                }`}
                title={showAiPanel ? "Ocultar painel de Análise Exegética IA" : "Exibir painel de Análise Exegética IA"}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{showAiPanel ? 'Ocultar IA' : 'Análise IA'}</span>
              </button>
            )}
            {propositions.length > 0 && (
              <button
                onClick={() => {
                  if (activeAbortControllerRef.current) {
                    activeAbortControllerRef.current.abort();
                  }
                  setCurrentId(null);
                  setTitle('Análise sem título');
                  setPropositions([]);
                  setArcNodes([]);
                  setText('');
                  setSelectedBook('Gênesis');
                  setSelectedChapter('1');
                  setSelectedStartVerse('');
                  setSelectedEndVerse('');
                  setShowAiPanel(false);
                  setIsAiPanelMaximized(false);
                  setAiAnalysisText(null);
                }}
                className="bg-white border border-slate-200 text-slate-600 px-3 py-1.5 text-xs sm:text-sm rounded-lg font-medium hover:bg-slate-50 hover:text-slate-900 transition-colors flex items-center justify-center whitespace-nowrap shrink-0"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Board Section */}
        <div id="board-section" className="flex-1 flex flex-col lg:flex-row min-h-0 bg-slate-50 relative overflow-hidden">
          <div className={`flex-1 flex flex-col min-h-0 relative ${isAiPanelMaximized && showAiPanel ? 'hidden' : 'flex'}`}>
            <ErrorBoundary>
              <ArcingBoard
                propositions={propositions}
                setPropositions={handleSetPropositions}
                nodes={arcNodes}
                setNodes={handleSetArcNodes}
                title={title}
                aiAnalysisText={aiAnalysisText}
                onSelectPresetPassage={(preset) =>
                  analyzeReference(preset.book, preset.chapter, preset.startVerse, preset.endVerse)
                }
                onOpenCustomText={() => setIsCustomTextOpen(true)}
              />
            </ErrorBoundary>
          </div>
          {showAiPanel && (propositions.length > 0 || isAnalyzingFull || aiAnalysisText) && (
            <div 
              className={`ai-panel-dynamic w-full border-t lg:border-t-0 lg:border-l border-slate-200 bg-white shrink-0 shadow-[-4px_0_15px_-3px_rgba(0,0,0,0.05)] z-40 relative flex flex-col ${
                isAiPanelMaximized ? '!w-full !max-w-full !h-full !max-h-full !flex-1' : ''
              }`}
              style={!isAiPanelMaximized ? ({ '--ai-panel-w': `${aiPanelWidth}px`, '--ai-panel-h': `${aiPanelHeight}px` } as React.CSSProperties) : undefined}
            >
              <style>{ `
                @media (min-width: 1024px) { 
                  .ai-panel-dynamic:not(.\\!w-full) { 
                    width: min(var(--ai-panel-w), calc(100vw - 60px)) !important; 
                    max-width: calc(100vw - 60px) !important; 
                    flex: 0 0 min(var(--ai-panel-w), calc(100vw - 60px)) !important; 
                    height: 100%; 
                  } 
                }
                @media (max-width: 1023px) { 
                  .ai-panel-dynamic:not(.\\!h-full) { 
                    height: min(var(--ai-panel-h), calc(100vh - 120px)) !important; 
                    max-height: calc(100vh - 120px) !important; 
                    flex: 0 0 min(var(--ai-panel-h), calc(100vh - 120px)) !important; 
                    width: 100%; 
                  } 
                }
              ` }</style>
              <div className="flex-1 h-full flex flex-col w-full min-w-0">
                {!isAiPanelMaximized && (
                  <>
                    {/* Desktop Drag Handle (Width) */}
                    <div 
                      className="hidden lg:block absolute left-0 top-0 bottom-0 w-3 -ml-1.5 cursor-col-resize hover:bg-indigo-500/20 active:bg-indigo-500/40 transition-colors z-50 group"
                      title="Arraste para ajustar a largura da análise"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        isDragging.current = 'width';
                        document.body.style.cursor = 'col-resize';
                        document.body.style.userSelect = 'none';
                      }}
                      onTouchStart={(e) => {
                        isDragging.current = 'width';
                        document.body.style.userSelect = 'none';
                      }}
                    >
                      <div className="w-0.5 h-8 bg-slate-300 rounded group-hover:bg-indigo-500 absolute top-1/2 -translate-y-1/2 left-1 transition-colors" />
                    </div>
                    {/* Mobile/Tablet Drag Handle (Height) */}
                    <div 
                      className="lg:hidden absolute left-0 right-0 top-0 h-4 -mt-2 cursor-row-resize hover:bg-indigo-500/20 active:bg-indigo-500/40 transition-colors z-50 flex items-center justify-center group"
                      title="Arraste para ajustar a altura da análise"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        isDragging.current = 'height';
                        document.body.style.cursor = 'row-resize';
                        document.body.style.userSelect = 'none';
                      }}
                      onTouchStart={(e) => {
                        isDragging.current = 'height';
                        document.body.style.userSelect = 'none';
                      }}
                    >
                      <div className="w-12 h-1 bg-slate-300 rounded group-hover:bg-indigo-500 transition-colors" />
                    </div>
                  </>
                )}
                <AiAnalysisPanel 
                  content={aiAnalysisText} 
                  isLoading={isAnalyzingFull} 
                  onClose={() => {
                    setShowAiPanel(false);
                    setIsAiPanelMaximized(false);
                  }}
                  isMaximized={isAiPanelMaximized}
                  onToggleMaximize={() => setIsAiPanelMaximized(prev => !prev)}
                  passageTitle={title !== 'Análise sem título' ? title : undefined}
                  onRegenerate={() => runAiFullAnalysis(text, currentId, title)}
                />
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="h-8 bg-slate-900 border-t border-slate-800 items-center justify-between px-5 text-[11px] text-slate-400 shrink-0 hidden sm:flex z-50">
        <div className="flex items-center gap-3 truncate">
          <span className="text-slate-300 font-medium">
            {user
              ? currentId
                ? 'Sincronizado na nuvem'
                : 'Rascunho não salvo'
              : 'Modo local (entre para salvar na nuvem)'}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400 whitespace-nowrap">
          <span>Ctrl+S Salvar</span>
          <span className="opacity-40">·</span>
          <span>Ctrl+Z Desfazer</span>
          <span className="opacity-40">·</span>
          <span>Ctrl+Clique Dividir</span>
          <span className="opacity-40">·</span>
          <span>Shift+Clique Unir</span>
        </div>
      </footer>
      
      <RelationsGuide isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
      <SavedAnalysesModal 
        isOpen={isSavedModalOpen} 
        onClose={() => setIsSavedModalOpen(false)} 
        savedItems={savedItems}
        onLoad={handleLoad}
        onDelete={handleDelete}
        onDuplicate={handleDuplicate}
        onNew={handleNew}
        user={user}
        onLogin={() => handleLogin('auto')}
        onOpenKeyLogin={openManualKeyLogin}
      />
      <LoginHelpModal
        isOpen={loginHelp.isOpen}
        onClose={() => setLoginHelp(prev => ({ ...prev, isOpen: false }))}
        errorCode={loginHelp.errorCode}
        errorMessage={loginHelp.errorMessage}
        proxyAvailable={loginHelp.proxyAvailable}
        isLoggingIn={isLoggingIn}
        onRetry={(mode) => handleLogin(mode)}
        onSessionRestored={(info) => showNotification(`Conectado como ${info.displayName}!`)}
      />
      <SessionTransferModal
        isOpen={isSessionTransferOpen}
        onClose={() => setIsSessionTransferOpen(false)}
        user={user}
      />
      <CustomTextModal
        isOpen={isCustomTextOpen}
        onClose={() => setIsCustomTextOpen(false)}
        onSubmit={handleCustomTextSubmit}
      />

      {/* Cloud Notification Toast */}
      {notification && (
        <div 
          className={`fixed bottom-5 right-5 z-[200] px-4 py-2.5 rounded-xl shadow-2xl text-xs sm:text-sm font-medium flex items-center gap-2.5 border transition-all ${
            notification.type === 'success' 
              ? 'bg-slate-900 text-emerald-400 border-emerald-500/40' 
              : 'bg-red-950 text-red-200 border-red-700/60'
          }`}
        >
          {notification.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          )}
          <span>{notification.message}</span>
        </div>
      )}
    </div>
  );
}
