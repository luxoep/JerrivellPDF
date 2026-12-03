// SPDX-License-Identifier: MIT OR Apache-2.0
import React from 'react';
import {createRoot} from 'react-dom/client';
import SolidWorksCompareApp from './SolidWorksCompareApp';
import '../styles.css';
import '../jerry-theme.css';
import '../ui-polish.css';
import './solidworks-compare.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><SolidWorksCompareApp/></React.StrictMode>);
