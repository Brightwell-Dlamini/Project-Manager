/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { AuthProvider } from './contexts/AuthContext';
import { WorkspaceShell } from './WorkspaceShell';

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}
