#!/bin/bash

# Exit immediately if a command exits with a non-zero status
set -e

# Check that both required arguments are provided
if [ "$#" -ne 2 ]; then
    echo "Usage: $0 <username> <collection>"
    echo "Example: $0 username changeHistory"
    exit 1
fi

USERNAME="$1"
COLLECTION="$2"
CONFIG_FILE="${USERNAME}.txt"
OUTPUT_FILE="${COLLECTION}.json"

# Verify that the configuration file exists
if [ ! -f "$CONFIG_FILE" ]; then
    echo "Error: File '$CONFIG_FILE' not found in the current directory."
    exit 1
fi

# Extract MONGO_URL from the file and strip any surrounding quotes
MONGO_URL=$(grep -E '^MONGO_URL=' "$CONFIG_FILE" | head -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'")

if [ -z "$MONGO_URL" ]; then
    echo "Error: MONGO_URL line not found in '$CONFIG_FILE'."
    exit 1
fi

# Check if mongoexport is installed
if ! command -v mongoexport &> /dev/null; then
    echo "Error: 'mongoexport' command not found. Please install MongoDB Database Tools."
    exit 1
fi

echo "Exporting collection '$COLLECTION' from database '$USERNAME' to '$OUTPUT_FILE'..."

# Run the export (by default, mongoexport outputs one JSON document per line)
mongoexport --uri="$MONGO_URL" --db="$USERNAME" --collection="$COLLECTION" --out="$OUTPUT_FILE"

echo "Done! Data saved to '$OUTPUT_FILE'."
