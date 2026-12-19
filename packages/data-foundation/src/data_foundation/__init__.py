__version__ = "0.1.0"


class DataFoundationError(Exception):
    kind = "data-foundation-error"


class CaptureError(DataFoundationError):
    kind = "capture"


class ReceiptError(DataFoundationError):
    kind = "receipt"


class ConfigError(DataFoundationError):
    kind = "config"


class MappingError(DataFoundationError):
    kind = "mapping"


class BuildError(DataFoundationError):
    kind = "build"


class DuplicateConflictError(DataFoundationError):
    kind = "duplicate-conflict"


class ManifestError(DataFoundationError):
    kind = "manifest"


class VerificationError(DataFoundationError):
    kind = "verification"
