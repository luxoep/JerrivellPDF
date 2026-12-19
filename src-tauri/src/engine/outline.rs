// SPDX-License-Identifier: MIT OR Apache-2.0
use super::*;
use std::collections::HashSet;

/// Read local destinations only. Never follow a URI, launch action or remote file.
/// Traverse iteratively to bound deep or cyclic bookmark trees and the IPC payload.
pub(super) fn read(document: &PdfDocument<'_>, pages: u32) -> Vec<OutlineEntry> {
    let mut result = Vec::new();
    let mut seen = HashSet::new();
    let mut stack = Vec::new();
    let mut bytes = 0;
    let bookmarks = document.bookmarks();
    if let Some(first) = bookmarks.root() {
        stack.push((first, 0u8));
    }
    while let Some((item, depth)) = stack.pop() {
        if seen.len() >= 4096 || bytes >= 256 * 1024 {
            break;
        }
        if !seen.insert(item.clone()) {
            continue;
        }
        if let Some(next) = item.next_sibling() {
            stack.push((next, depth));
        }
        let child = if depth < 31 { item.first_child() } else { None };
        let target = item
            .destination()
            .and_then(|d| d.page_index().ok())
            .or_else(|| {
                item.action()?
                    .as_local_destination_action()?
                    .destination()
                    .ok()?
                    .page_index()
                    .ok()
            })
            .and_then(|index| u32::try_from(index).ok())
            .filter(|&page| page < pages);
        let title = item
            .title()
            .unwrap_or_default()
            .chars()
            .filter(|c| !c.is_control())
            .take(256)
            .collect::<String>();
        let keep = !title.trim().is_empty() && (target.is_some() || child.is_some());
        if let Some(child) = child {
            stack.push((child, depth + u8::from(keep)));
        }
        if keep {
            bytes += title.len();
            result.push(OutlineEntry {
                title: title.trim().into(),
                depth,
                page_index: target,
            });
        }
    }
    result
}
