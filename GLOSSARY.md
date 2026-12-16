# bb distribution

The project distinguishes ownership of a capability from how people install and use it.

## Language

**Core**: The shared behavior and state that bb needs to provide a working development workspace even when optional features are disabled.

**Official plugin**: A plugin maintained and tested by invclaw/bb as part of the product. Official status does not imply that a plugin must be enabled.

**Third-party plugin**: A plugin maintained and released independently of invclaw/bb.

**Optional plugin**: A plugin that users can choose independently of the distribution and its **agent enhancements**. It may be an **official plugin** or a **third-party plugin**.

**Enhanced distribution**: The default Linux x64 and ARM64 distribution, including bb, built-in plugins, the AGY and Cursor SDK adapters, and their runtimes.

**Agent enhancement**: Additional capabilities for a specific agent. Users can enable AGY and Cursor enhancements independently.

**Plugin compatibility baseline**: The upstream bb version whose stable public plugin capabilities this distribution commits to supporting.

**Distribution extension**: A capability beyond the **plugin compatibility baseline**. Plugins that depend on it may require this distribution.
