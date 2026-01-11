import inquirer from 'inquirer';

// We need to import the internal ListPrompt class. 
// Since no types are available for internal files, we ignore TS errors.
// @ts-ignore
import ListPrompt from 'inquirer/lib/prompts/list.js';

export default class EscapableList extends ListPrompt {
    _run(cb: any) {
        // Listen for raw data to get instant ESC detection (bypassing readline's 500ms timeout)
        // @ts-ignore
        const onData = (chunk: any) => {
            if (chunk[0] === 0x1b && chunk.length === 1) {
                // Remove listener to prevent memory leaks/double triggers
                // @ts-ignore
                this.rl.input.removeListener('data', onData);
                // When ESC is pressed, submit 'back' immediately.
                // @ts-ignore
                this.onSubmit('back');
            }
        };

        // @ts-ignore
        this.rl.input.on('data', onData);

        // Also cleanup on finish
        // @ts-ignore
        this.rl.on('close', () => this.rl.input.removeListener('data', onData));

        return super._run(cb);
    }
}

// @ts-ignore
import CheckboxPrompt from 'inquirer/lib/prompts/checkbox.js';

export class EscapableCheckbox extends CheckboxPrompt {
    _run(cb: any) {
        // @ts-ignore
        const onData = (chunk: any) => {
            if (chunk[0] === 0x1b && chunk.length === 1) {
                // @ts-ignore
                this.rl.input.removeListener('data', onData);
                // @ts-ignore
                this.onSubmit([]);
            }
        };
        // @ts-ignore
        this.rl.input.on('data', onData);
        // @ts-ignore
        this.rl.on('close', () => this.rl.input.removeListener('data', onData));

        // @ts-ignore
        return super._run(cb);
    }
}

// @ts-ignore
import ConfirmPrompt from 'inquirer/lib/prompts/confirm.js';

export class EscapableConfirm extends ConfirmPrompt {
    _run(cb: any) {
        // @ts-ignore
        const onData = (chunk: any) => {
            if (chunk[0] === 0x1b && chunk.length === 1) {
                // @ts-ignore
                this.rl.input.removeListener('data', onData);
                // @ts-ignore
                this.onSubmit(false);
            }
        };
        // @ts-ignore
        this.rl.input.on('data', onData);
        // @ts-ignore
        this.rl.on('close', () => this.rl.input.removeListener('data', onData));

        // @ts-ignore
        return super._run(cb);
    }
}
