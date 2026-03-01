import { Request, Response, NextFunction } from 'express';
import { identifyContact } from '../services/identityService';
import { IdentifyRequest, IdentifyResponse } from '../types/contact';

/**
 * POST /identify
 *
 * Controller is intentionally thin:
 *  - Validate input
 *  - Delegate to service
 *  - Shape response
 */
export async function identifyHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    const { email, phoneNumber } = req.body as IdentifyRequest;

    // Guard: at least one field must be present
    if (!email && !phoneNumber) {
        res.status(400).json({
            error: 'At least one of `email` or `phoneNumber` must be provided.',
        });
        return;
    }

    try {
        const contact = await identifyContact(
            email?.trim() || undefined,
            phoneNumber?.toString().trim() || undefined,
        );

        const response: IdentifyResponse = { contact };
        res.status(200).json(response);
    } catch (err) {
        next(err); // pass to global error handler in app.ts
    }
}
