# Stage 2: from the frozen flows & bindings to links, page, Go journeys & manifest. Run from the ViewRight checkout.
# usage: make.sh FLOWKIT WORK_DIR
set -eu
KIT=$1 WORK=$2 Q=qa/flows
"$KIT" check -schema $Q/scripts/flow.schema.json -input D:/scratch/vr-blind2/input -flows $Q/flows
"$KIT" index -input D:/scratch/vr-blind2/input -flows $Q/flows -out $Q/links.json
"$KIT" html -flows $Q/flows -out $Q/flows.html
"$KIT" generate -flows $Q/flows -bindings $Q/bindings -out qa/go/flows -manifest $Q/journeys.part.toml
"$KIT" repeat -input D:/scratch/vr-blind2/input -flows $Q/flows -bindings $Q/bindings -work "$WORK"
python $Q/scripts/manifest.py journeys.toml $Q/journeys.part.toml
