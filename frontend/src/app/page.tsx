'use client';

import { useState } from 'react';
import { WorkspaceProvider } from '../providers/WorkspaceProvider';
import dynamic from 'next/dynamic';
const EditorPane = dynamic(() => import('../components/EditorPane').then(m => m.EditorPane), { ssr: false });
const TerminalPane = dynamic(() => import('../components/TerminalPane').then(m => m.TerminalPane), { ssr: false });
import { FileCode2, Package, Play, Save } from 'lucide-react';

const WORKSPACE_ID = '944cc624-ff37-4081-8900-20c067d7101a';
const USER_ID = '869246e7-d42e-42c6-8c46-3491c93b12eb';

const DEMO_FILES = [
  { id: '3925a951-bfb6-4f86-b709-1429c76c45f9', path: 'index.js', name: 'index.js', icon: FileCode2, color: 'text-yellow-400' },
  { id: '63357b39-d856-48aa-a0f6-6d9e3df5b5a9', path: 'package.json', name: 'package.json', icon: Package, color: 'text-green-400' },
  { id: 'c6d53b84-09a4-471b-85dc-5a8a3b76e911', path: 'main.cpp', name: 'main.cpp', icon: FileCode2, color: 'text-blue-500' },
  { id: '620652f2-9ceb-42ef-a369-139041156f87', path: 'script.py', name: 'script.py', icon: FileCode2, color: 'text-yellow-500' },
];

export default function Workspace() {
  const [activeFileId, setActiveFileId] = useState('3925a951-bfb6-4f86-b709-1429c76c45f9');
  const activeFile = DEMO_FILES.find((f) => f.id === activeFileId);

  return (
    <WorkspaceProvider workspaceId={WORKSPACE_ID} userId={USER_ID}>
      <div className="flex h-screen w-screen bg-[#1e1e1e] text-gray-300 font-sans overflow-hidden">
        
        {/* Sidebar */}
        <div className="w-64 bg-[#181818] border-r border-gray-700 flex flex-col">
          <div className="p-4 border-b border-gray-700 flex items-center justify-between">
            <h1 className="text-sm font-bold tracking-wider text-gray-200">DEMO SANDBOX</h1>
            <div className="flex gap-2">
              <button className="p-1 hover:bg-gray-700 rounded text-gray-400 hover:text-white transition-colors" title="Save">
                <Save size={16} />
              </button>
              <button className="p-1 hover:bg-green-900 rounded text-green-500 hover:text-green-400 transition-colors" title="Run">
                <Play size={16} />
              </button>
            </div>
          </div>
          
          <div className="flex-1 py-2">
            <div className="px-4 py-1 text-xs font-semibold text-gray-500 mb-2">FILES</div>
            {DEMO_FILES.map((file) => (
              <button
                key={file.id}
                onClick={() => setActiveFileId(file.id)}
                className={`w-full flex items-center px-4 py-1.5 text-sm transition-all ${
                  activeFileId === file.id
                    ? 'bg-[#37373d] text-white border-l-2 border-blue-500'
                    : 'text-gray-400 hover:bg-[#2a2d2e] hover:text-gray-300 border-l-2 border-transparent'
                }`}
              >
                <file.icon size={16} className={`mr-2 ${file.color}`} />
                {file.name}
              </button>
            ))}
          </div>
        </div>

        {/* Main Workspace Area */}
        <div className="flex-1 flex flex-col min-w-0">
          
          {/* Editor Header */}
          <div className="flex bg-[#1e1e1e] border-b border-gray-700 overflow-x-auto custom-scrollbar">
            {DEMO_FILES.map((file) => (
              <button
                key={file.id}
                onClick={() => setActiveFileId(file.id)}
                className={`flex items-center px-4 py-2 border-r border-gray-700 text-sm transition-colors min-w-[120px] ${
                  activeFileId === file.id 
                    ? 'bg-[#1e1e1e] text-white border-t-2 border-t-blue-500' 
                    : 'bg-[#2d2d2d] text-gray-400 border-t-2 border-t-transparent hover:bg-[#252525]'
                }`}
              >
                <file.icon size={14} className={`mr-2 ${file.color}`} />
                {file.name}
              </button>
            ))}
          </div>

          {/* Code Editor */}
          <div className="flex-[2] min-h-0 relative">
            {activeFile && (
              <EditorPane fileId={activeFile.id} filePath={activeFile.path} />
            )}
          </div>

          {/* Terminal */}
          <div className="flex-1 min-h-0 relative border-t border-gray-700">
            <TerminalPane />
          </div>
          
        </div>
      </div>
    </WorkspaceProvider>
  );
}
