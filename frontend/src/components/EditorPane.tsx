'use client';

import React, { useEffect, useRef, useState } from 'react';
import Editor, { useMonaco } from '@monaco-editor/react';
import { MonacoBinding } from 'y-monaco';
import { useWorkspace } from '../providers/WorkspaceProvider';

export function EditorPane({ fileId, filePath }: { fileId: string; filePath: string }) {
  const { doc, awareness, connected } = useWorkspace();
  const monaco = useMonaco();
  const [editorInstance, setEditorInstance] = useState<any>(null);
  const bindingRef = useRef<MonacoBinding | null>(null);
  const [language, setLanguage] = useState('javascript');

  useEffect(() => {
    if (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) setLanguage('typescript');
    else if (filePath.endsWith('.html')) setLanguage('html');
    else if (filePath.endsWith('.css')) setLanguage('css');
    else if (filePath.endsWith('.json')) setLanguage('json');
    else if (filePath.endsWith('.md')) setLanguage('markdown');
    else setLanguage('javascript');
  }, [filePath]);

  const handleEditorDidMount = (editor: any) => {
    setEditorInstance(editor);
  };

  useEffect(() => {
    if (!doc || !awareness || !editorInstance || !monaco) return;

    // Clean up previous binding if file changes
    if (bindingRef.current) {
      bindingRef.current.destroy();
      bindingRef.current = null;
    }

    const ytext = doc.getText(fileId);
    
    bindingRef.current = new MonacoBinding(
      ytext,
      editorInstance.getModel(),
      new Set([editorInstance]),
      awareness
    );

    return () => {
      if (bindingRef.current) {
        bindingRef.current.destroy();
        bindingRef.current = null;
      }
    };
  }, [doc, awareness, fileId, monaco, editorInstance]);

  return (
    <div className="w-full h-full relative">
      <Editor
        height="100%"
        language={language}
        theme="vs-dark"
        path={filePath} // Helps Monaco with intellisense across models
        onMount={handleEditorDidMount}
        options={{
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 14,
          fontFamily: 'Menlo, Monaco, "Courier New", monospace',
          wordWrap: 'on',
          scrollBeyondLastLine: false,
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
        }}
      />
      {!connected && (
        <div className="absolute top-0 right-0 m-4 px-3 py-1 bg-red-500/20 border border-red-500 text-red-200 text-xs rounded-md backdrop-blur-md">
          Offline
        </div>
      )}
    </div>
  );
}
